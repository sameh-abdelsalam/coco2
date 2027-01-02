package orders

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/platform/testdb"
)

// Tests against a real PostgreSQL (GitHub Actions). Skipped without TEST_DATABASE_URL.

func newTenant(t *testing.T, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(context.Background(), "متجر "+suffix, "store-"+suffix,
		"المالك", "", "owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatalf("register tenant: %v", err)
	}
	return u.TenantID
}

// fixtureCases are the dashboard's sample return cases; the store reads them like it will read
// the real table in O6, so refund rules match the dashboard.
func fixtureCases(t *testing.T) []ReturnCaseMoney {
	t.Helper()
	var cases []ReturnCaseMoney
	for _, raw := range loadParityFixture(t).ReturnCases {
		var c ReturnCaseMoney
		if err := json.Unmarshal(raw, &c); err != nil {
			t.Fatalf("decode return case: %v", err)
		}
		cases = append(cases, c)
	}
	return cases
}

// seedFixture saves the 38 sample orders through the same write path the API uses. Order ids
// change to database ids, so the sample return cases are pointed at the saved ids.
func seedFixture(t *testing.T, s *Store, tid uuid.UUID) []FullOrder {
	t.Helper()
	f := loadParityFixture(t)
	cases := fixtureCases(t)
	s.returnCases = func(context.Context, pgx.Tx, uuid.UUID, []string) ([]ReturnCaseMoney, error) { return cases, nil }
	var saved []FullOrder
	ctx := context.Background()
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		for _, fo := range f.Orders {
			var o FullOrder
			if err := json.Unmarshal(fo.Input, &o); err != nil {
				return err
			}
			sampleID := o.ID
			o, d := derive(o, RuleContext{ReturnCases: cases})
			id, err := insertOrder(ctx, tx, tid, o, d)
			if err != nil {
				return err
			}
			o.ID = id
			for i := range cases {
				if cases[i].OrderID == sampleID {
					cases[i].OrderID = id
				}
			}
			if err := replaceItems(ctx, tx, tid, id, o.Items); err != nil {
				return err
			}
			if err := appendLedger(ctx, tx, tid, id, o.Ledger, time.Now()); err != nil {
				return err
			}
			if err := appendHistory(ctx, tx, tid, id, o.History, time.Now()); err != nil {
				return err
			}
			saved = append(saved, o)
		}
		return nil
	})
	if err != nil {
		t.Fatalf("seed fixture: %v", err)
	}
	return saved
}

func TestStoreRoundTripKeepsParity(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	saved := seedFixture(t, s, tid)
	f := loadParityFixture(t)
	ctx := context.Background()

	for i, o := range saved {
		v, err := s.Get(ctx, tid, o.ID)
		if err != nil {
			t.Fatalf("get %s: %v", o.OrderNumber, err)
		}
		e := f.Orders[i].Expected
		if v.StatusView != e.StatusView || v.PaymentStatus != e.PaymentStatus || v.PaidAmount != money.FromEGP(e.PaidAmount) {
			t.Errorf("%s after saving: status %s/%s paid %v, want %s/%s %v", o.OrderNumber,
				v.StatusView, v.PaymentStatus, v.PaidAmount, e.StatusView, e.PaymentStatus, e.PaidAmount)
		}
		if len(v.Items) != len(o.Items) || len(v.Ledger) != len(o.Ledger) || len(v.History) != len(o.History) {
			t.Errorf("%s lost child rows: items %d/%d ledger %d/%d history %d/%d", o.OrderNumber,
				len(v.Items), len(o.Items), len(v.Ledger), len(o.Ledger), len(v.History), len(o.History))
		}
		if len(v.Actions) != len(e.Actions) {
			t.Errorf("%s actions: got %d, want %d", o.OrderNumber, len(v.Actions), len(e.Actions))
		}
	}
}

func TestListTabsCountsAndPages(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	seedFixture(t, s, tid)
	f := loadParityFixture(t)
	ctx := context.Background()

	want := TabCounts{"all": len(f.Orders)}
	// An order waiting for a transfer counts only in waiting_payment, so the status tabs and
	// waiting_payment add up to all (third live review, H-5).
	for _, fo := range f.Orders {
		if fo.Expected.WaitsForTransfer && fo.Expected.StatusView != "action_needed" {
			want["waiting_payment"]++
		} else {
			want[fo.Expected.StatusView]++
		}
	}
	list := func(q string) Page {
		t.Helper()
		v, _ := url.ParseQuery(q)
		p, err := s.List(ctx, tid, ParseListParams(v, time.Now(), s.loc))
		if err != nil {
			t.Fatalf("list %q: %v", q, err)
		}
		return p
	}

	first := list("")
	for tab, n := range want {
		if first.TabCounts[tab] != n {
			t.Errorf("tab %s: got %d, want %d", tab, first.TabCounts[tab], n)
		}
	}
	sum := 0
	for tab, n := range first.TabCounts {
		if tab != "all" {
			sum += n
		}
	}
	if sum != first.TabCounts["all"] {
		t.Errorf("status tabs add up to %d, want %d", sum, first.TabCounts["all"])
	}
	if first.Total != 38 || len(first.Orders) != defaultPageSize {
		t.Errorf("first page: total %d, rows %d", first.Total, len(first.Orders))
	}
	if p := list("limit=25&page=2"); len(p.Orders) != 13 || p.Total != 38 {
		t.Errorf("page 2 of 25: got %d rows of %d, want 13 of 38", len(p.Orders), p.Total)
	}
	for tab, n := range want {
		if tab == "all" {
			continue
		}
		if p := list("limit=200&tab=" + tab); p.Total != n {
			t.Errorf("tab=%s lists %d, want %d", tab, p.Total, n)
		}
	}
	if p := list("search=" + url.QueryEscape(f.Orders[0].Expected.StatusView)); p.Total != 0 {
		t.Errorf("search for a status id should match nothing, got %d", p.Total)
	}
	// A whole number and a whole mobile take the indexed paths and still find the order.
	o := first.Orders[0]
	if p := list("search=" + url.QueryEscape(strings.ToLower(o.OrderNumber))); p.Total != 1 || p.Orders[0].OrderNumber != o.OrderNumber {
		t.Errorf("search by number %s: got %d", o.OrderNumber, p.Total)
	}
	if p := list("search=" + url.QueryEscape(o.CustomerPhone)); p.Total < 1 {
		t.Errorf("search by phone %s found nothing", o.CustomerPhone)
	}
}

func TestCreateNumbersAndValidates(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()

	req := CreateRequest{
		CustomerName: "منى أحمد", CustomerPhone: "01012345678", CustomerGovernorate: "القاهرة",
		CustomerAddress: "شارع التحرير، الدقي", Items: []OrderItem{{Name: "حقيبة", Quantity: 2, UnitPrice: 20000}},
		Total: 45000, ShippingFee: 5000, Carrier: "bosta", CarrierLabel: "بوسطة", PaymentPlan: "cod",
	}
	a, err := s.Create(ctx, tid, req, "المالك")
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	b, err := s.Create(ctx, tid, req, "المالك")
	if err != nil {
		t.Fatalf("create second: %v", err)
	}
	if a.OrderNumber != "OR-10401" || b.OrderNumber != "OR-10402" {
		t.Errorf("numbers: %s, %s", a.OrderNumber, b.OrderNumber)
	}
	// A deleted order's number is never given again (third live review, H-2).
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `DELETE FROM orders WHERE tenant_id = $1 AND order_number = 'OR-10402'`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if c, err := s.Create(ctx, tid, req, "المالك"); err != nil || c.OrderNumber != "OR-10403" {
		t.Errorf("after a delete: %s %v", c.OrderNumber, err)
	}
	if a.StatusView != "new" || a.NeedsActionReason != "" || a.MoneySummary.DueOnDelivery != 45000 {
		t.Errorf("new order: %s %q due %v", a.StatusView, a.NeedsActionReason, a.MoneySummary.DueOnDelivery)
	}
	// The creation line is drawn by the dashboard; the stored log starts with the customer's tier, then
	// the confirmation state.
	// The platform part depends on other tests' orders for the same number, so only its place is checked.
	texts, rated := map[string]bool{}, false
	for _, h := range a.History {
		texts[h.Text] = true
		rated = rated || (strings.HasPrefix(h.Text, "تقييم العميل: عميل جديد، ") && strings.Contains(h.Text, "على المنصة") && strings.HasSuffix(h.Text, ". المطلوب: تأكيد الطلب إجباري"))
	}
	if len(a.History) != 2 || !rated || !texts["الطلب بانتظار تأكيدك بالهاتف"] {
		t.Errorf("history: %+v", a.History)
	}

	bad := req
	bad.CustomerPhone = "0123"
	bad.Items = nil
	_, err = s.Create(ctx, tid, bad, "المالك")
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields["phone"] == "" || ve.Fields["products"] == "" {
		t.Fatalf("want phone and products errors, got %v", err)
	}

	wallet := req
	wallet.PaymentPlan = "wallet"
	wallet.Transfer = &TransferInput{Channel: "coco_pay"}
	w, err := s.Create(ctx, tid, wallet, "المالك")
	if err != nil {
		t.Fatalf("create wallet: %v", err)
	}
	if w.PaymentStatus != "awaiting_transfer" || w.Transfer == nil || w.Transfer.Amount != 45000 {
		t.Errorf("wallet order: %s %+v", w.PaymentStatus, w.Transfer)
	}
}

func TestUpdateAndDelete(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	s.SetPricer(keepPricer{})
	tid := newTenant(t, pool)
	ctx := context.Background()
	o, err := s.Create(ctx, tid, CreateRequest{
		CustomerName: "سارة", CustomerPhone: "01112345678", CustomerGovernorate: "الجيزة", CustomerAddress: "الهرم",
		Items: []OrderItem{{Name: "عباية", Quantity: 1, UnitPrice: 30000}}, Total: 35000, ShippingFee: 5000,
		Carrier: "bosta", PaymentPlan: "cod",
	}, "المالك")
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	u, err := s.Update(ctx, tid, o.ID, UpdateRequest{
		CustomerName: "سارة علي", CustomerPhone: "01112345678", CustomerGovernorate: "الجيزة", CustomerAddress: "الهرم",
		Items: []OrderItem{{Name: "عباية", Quantity: 2, UnitPrice: 30000}}, ShippingFee: 6000,
	}, "المالك")
	if err != nil {
		t.Fatalf("update: %v", err)
	}
	if u.Total != 66000 || u.CustomerName != "سارة علي" || u.ItemsCount != 2 || len(u.History) != 3 /* tier + confirmation state + edit */ {
		t.Errorf("after edit: total %v name %s count %d history %d", u.Total, u.CustomerName, u.ItemsCount, len(u.History))
	}
	if err := s.Delete(ctx, tid, o.ID); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if _, err := s.Get(ctx, tid, o.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("deleted order still found: %v", err)
	}
}

// A percent code follows the products of an edit, at the percent the customer got; a fixed one stays.
func TestEditCountsPercentCodeAgain(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	s.SetPricer(keepPricer{})
	tid := newTenant(t, pool)
	ctx := context.Background()
	codes := discounts.NewPGStore(pool)
	for _, c := range []struct {
		code, kind     string
		value, percent money.Piasters
		off, after     money.Piasters
	}{{"TEN", "percent", 1000, 1000, 10000, 5000}, {"FIFTY", "fixed", 5000, 0, 5000, 5000}} {
		if _, err := codes.Create(ctx, tid, discounts.Discount{Code: c.code, Type: c.kind, Value: c.value, Active: true}); err != nil {
			t.Fatal(err)
		}
		req := CreateRequest{CustomerName: "سارة", CustomerPhone: "01112345678", CustomerGovernorate: "الجيزة", CustomerAddress: "الهرم",
			Items: []OrderItem{{Name: "شنطة", Quantity: 2, UnitPrice: 50000}}, Total: 100000 - c.off, DiscountCode: c.code, Carrier: "bosta", PaymentPlan: "cod",
			Pricing: &OrderPricing{Products: 100000, CodeDiscount: c.off, CodePercent: c.percent, Total: 100000 - c.off}}
		o, err := s.Create(ctx, tid, req, "المالك")
		if err != nil || o.CodeDiscount != c.off {
			t.Fatalf("%s: create %v, discount %v", c.code, err, o.CodeDiscount)
		}
		o, err = s.Update(ctx, tid, o.ID, UpdateRequest{CustomerName: "سارة", CustomerPhone: "01112345678", CustomerGovernorate: "الجيزة",
			CustomerAddress: "الهرم", Items: []OrderItem{{Name: "شنطة", Quantity: 1, UnitPrice: 50000}}}, "المالك")
		if err != nil || o.CodeDiscount != c.after || o.Pricing.CodeDiscount != c.after || o.Total != 50000-c.after {
			t.Fatalf("%s: edit %v, discount %v, total %v", c.code, err, o.CodeDiscount, o.Total)
		}
	}
}

func TestListCustomerFiltersAndFlags(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	saved := seedFixture(t, s, tid)
	ctx := context.Background()
	list := func(q string) Page {
		t.Helper()
		v, _ := url.ParseQuery(q)
		p, err := s.List(ctx, tid, ParseListParams(v, time.Now(), s.loc))
		if err != nil {
			t.Fatalf("list %q: %v", q, err)
		}
		return p
	}

	// Two counted orders from one new number, two hours apart: a duplicate pair.
	var pair []FullOrder
	for _, o := range saved {
		if o.DeliveryStatus != "cancelled_before_ship" && len(pair) < 2 {
			pair = append(pair, o)
		}
	}
	err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		for i, o := range pair {
			if _, err := tx.Exec(ctx, `UPDATE orders SET customer_phone = '01099999999', created_at = NOW() - make_interval(hours => $3)
				WHERE tenant_id = $1 AND id::text = $2`, tid, o.ID, i*2); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	dup := list("limit=200&customerStatus=duplicate")
	for _, o := range pair {
		found := false
		for _, v := range dup.Orders {
			if v.ID == o.ID {
				found = v.Flags != nil && len(v.Flags.DuplicateOf) > 0
			}
		}
		if !found {
			t.Errorf("%s should be listed and flagged as a duplicate", o.OrderNumber)
		}
	}
	if p := list("customer=0109-999-9999"); p.Total != 2 {
		t.Errorf("customer filter: got %d, want 2", p.Total)
	}
	if p := list("number=" + strings.ToLower(pair[0].OrderNumber)); p.Total != 1 || p.Orders[0].ID != pair[0].ID {
		t.Errorf("number filter: got %d", p.Total)
	}

	// A blocked customer whose number is written with dashes still blocks those orders.
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO customers (tenant_id, name, phone, governorate, blocked, blocked_reason)
			VALUES ($1, 'Test', '010-9999-9999', 'القاهرة', true, 'كثير الرفض')`, tid)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	blocked := list("limit=200&customerStatus=blocked")
	if blocked.Total != 2 {
		t.Fatalf("blocked filter: got %d, want 2", blocked.Total)
	}
	for _, v := range blocked.Orders {
		if v.Flags == nil || v.Flags.Blocked != "عميل محظور: كثير الرفض" {
			t.Errorf("%s blocked flag: %+v", v.OrderNumber, v.Flags)
		}
	}
	// The customers list carries the totals of the customer's orders.
	cs := customers.NewPGStore(pool)
	byPhone, err := cs.List(ctx, tid, customers.ParseListParams(url.Values{"phone": {"0109-999-9999"}}))
	if err != nil || byPhone.Total != 1 {
		t.Fatalf("customer by phone: %d, %v", byPhone.Total, err)
	}
	if b, _ := cs.List(ctx, tid, customers.ParseListParams(url.Values{"tab": {"blocked"}})); b.Total != 1 || b.TabCounts["blocked"] != 1 {
		t.Errorf("blocked tab: %d listed, counter %d", b.Total, b.TabCounts["blocked"])
	}
	if f, _ := cs.List(ctx, tid, customers.ParseListParams(url.Values{"search": {"Test"}})); f.Total != 1 {
		t.Errorf("search by name: %d", f.Total)
	}
	// Purchases are delivered orders only (a cancelled or refused order is not spending).
	var spent money.Piasters
	for _, o := range pair {
		if o.DeliveryStatus == "delivered" || o.DeliveryStatus == "partial_return" {
			spent += o.Total
		}
	}
	for _, c := range byPhone.Customers {
		if c.Name == "Test" && (c.OrdersCount != 2 || c.TotalSpent != spent || c.LastOrderDate != pair[0].Date) {
			t.Errorf("customer totals: %d orders, %v spent, last %q", c.OrdersCount, c.TotalSpent, c.LastOrderDate)
		}
	}
	one, err := s.Get(ctx, tid, pair[0].ID)
	if err != nil || one.Flags == nil || one.Flags.Blocked == "" {
		t.Errorf("one order should carry its flags: %+v %v", one.Flags, err)
	}
}

// The database keeps one transfer reference on one order of a store (migration 0051): a line the
// unique index refuses becomes the same refusal the checks give, and only transfer lines with a
// number are held to it.
func TestLedgerRefusesSecondTransferReference(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	a := newWalletOrder(t, s, tid, 50000)
	b := newWalletOrder(t, s, tid, 60000)
	now := time.Now()

	// The first line is saved by hand, as if its order was confirmed before this pass.
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO order_money_ledger (tenant_id, order_id, kind, amount_piasters, channel, reference)
			VALUES ($1, $2::uuid, 'transfer', 50000, 'instapay', 'IP-DUP')`, tid, a.ID)
		return err
	}); err != nil {
		t.Fatal(err)
	}

	// The same number on another order is refused by the index, with the checked path's message.
	err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if err := appendLedger(ctx, tx, tid, b.ID, []MoneyEntry{{Kind: "transfer", Amount: 50000, Channel: "coco_pay", Reference: "IP-DUP"}}, now); !errors.Is(err, errTransferRefUsed) {
			return fmt.Errorf("want the used-reference refusal, got %v", err)
		}
		return errTransferRefUsed // the transaction is aborted; rolling back is the only end
	})
	if !errors.Is(err, errTransferRefUsed) {
		t.Fatalf("want the used-reference refusal, got %v", err)
	}

	// A refund line may carry the same number: the index holds transfers only.
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return appendLedger(ctx, tx, tid, b.ID, []MoneyEntry{{Kind: "refund", Amount: 1000, Reference: "IP-DUP"}}, now)
	}); err != nil {
		t.Fatal(err)
	}
}

// After shipping, an edit may correct the address but never the money or the customer's number;
// before shipping, a corrected number moves the open order to that customer's record.
func TestEditAfterShippingAndPhoneCorrection(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	s.SetPricer(keepPricer{})
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "قميص", 10)
	ctx := context.Background()
	o := newCodOrder(t, s, tid, "قميص", 1)
	reqOf := func(v OrderView) UpdateRequest {
		return UpdateRequest{CustomerName: v.CustomerName, CustomerPhone: v.CustomerPhone,
			CustomerGovernorate: v.CustomerGovernorate, CustomerArea: v.CustomerArea,
			CustomerAddress: v.CustomerAddress, Items: v.Items, ShippingFee: v.ShippingFee}
	}
	// Correcting the number before shipping moves the open order.
	req := reqOf(o)
	req.CustomerPhone = "01099998888"
	if _, err := s.Update(ctx, tid, o.ID, req, "المالك"); err != nil {
		t.Fatal(err)
	}
	var oldOpen, newOpen int
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT COALESCE((SELECT open_orders FROM customers WHERE tenant_id=$1 AND phone='01012345678'),0),
			COALESCE((SELECT open_orders FROM customers WHERE tenant_id=$1 AND phone='01099998888'),0)`, tid).Scan(&oldOpen, &newOpen)
	}); err != nil {
		t.Fatal(err)
	}
	if oldOpen != 0 || newOpen != 1 {
		t.Fatalf("open orders after a phone correction: old %d new %d", oldOpen, newOpen)
	}
	for _, step := range []string{"confirm", "process"} {
		if _, err := s.RunAction(ctx, tid, o.ID, step, ActionInput{}, Actor{Name: "المالك", Member: true}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "ship", ActionInput{Carrier: "own"}, Actor{Name: "المالك", Member: true}); err != nil {
		t.Fatal(err)
	}
	got, _ := s.Get(ctx, tid, o.ID)
	req = reqOf(got)
	req.ShippingFee = 0
	if _, err := s.Update(ctx, tid, o.ID, req, "المالك"); err == nil {
		t.Fatal("the shipping fee of a shipped order must not change")
	}
	req = reqOf(got)
	req.CustomerPhone = "01011112222"
	if _, err := s.Update(ctx, tid, o.ID, req, "المالك"); err == nil {
		t.Fatal("the phone of a shipped order must not change")
	}
	req = reqOf(got)
	req.CustomerAddress = "عنوان مصحح"
	if _, err := s.Update(ctx, tid, o.ID, req, "المالك"); err != nil {
		t.Fatalf("correcting the address after shipping must stay possible: %v", err)
	}
}

// Searching a customer's number as they wrote it (+20, Arabic digits) finds their order, and a
// brand-new customer is not "high delivery".
func TestListSearchPhoneFormsAndHighDelivery(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "قميص", 10)
	ctx := context.Background()
	o := newCodOrder(t, s, tid, "قميص", 1)
	for _, q := range []string{"01012345678", "+201012345678", "00201012345678", "٠١٠١٢٣٤٥٦٧٨"} {
		page, err := s.List(ctx, tid, ListParams{Search: q, Tab: "all", PaymentStatus: "all", PaymentMethod: "all", Page: 1, Limit: 10})
		if err != nil || page.Total != 1 || page.Orders[0].ID != o.ID {
			t.Fatalf("search %q: total %d err %v", q, page.Total, err)
		}
	}
	page, err := s.List(ctx, tid, ListParams{CustomerStatus: "high_delivery", Tab: "all", PaymentStatus: "all", PaymentMethod: "all", Page: 1, Limit: 10})
	if err != nil || page.Total != 0 {
		t.Fatalf("a new customer is not high delivery: total %d err %v", page.Total, err)
	}
}

// A page shows its own orders newest first, a search counts what it found on every page, and a page
// past the last one still says how many there are.
func TestListPagesAndSearchCount(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "قميص", 10)
	var newest []string
	for range 3 {
		newest = append([]string{newCodOrder(t, s, tid, "قميص", 1).ID}, newest...)
	}
	for _, search := range []string{"", "or-"} {
		for page := 1; page <= 4; page++ {
			p, err := s.List(context.Background(), tid, ListParams{Search: search, Tab: "all", PaymentStatus: "all", PaymentMethod: "all", Page: page, Limit: 1})
			if err != nil || p.Total != 3 {
				t.Fatalf("search %q page %d: total %d err %v", search, page, p.Total, err)
			}
			if page == 4 && len(p.Orders) != 0 || page < 4 && (len(p.Orders) != 1 || p.Orders[0].ID != newest[page-1]) {
				t.Errorf("search %q page %d: %d orders, not the one expected", search, page, len(p.Orders))
			}
		}
	}
}
