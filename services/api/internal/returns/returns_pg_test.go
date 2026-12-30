package returns

import (
	"context"
	"errors"
	"net/url"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/platform/testdb"
)

// Return cases against a real PostgreSQL. Skipped without TEST_DATABASE_URL.

var owner = orders.Actor{Name: "المالك"}

type fixture struct {
	t      *testing.T
	ctx    context.Context
	tid    uuid.UUID
	orders *orders.Store
	cases  *Store
}

func setup(t *testing.T) fixture {
	t.Helper()
	pool := testdb.Open(t)
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(context.Background(), "متجر", "rt-"+suffix, "المالك", "", "rt-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	os := orders.NewStore(pool)
	f := fixture{t: t, ctx: context.Background(), tid: u.TenantID, orders: os, cases: NewStore(pool, os)}
	f.product("قميص", 5, 28000)
	f.product("بنطلون", 5, 40000)
	return f
}

func (f fixture) product(name string, stock int, price int64) {
	err := db.WithTenantTx(f.ctx, f.cases.pool, f.tid, func(tx pgx.Tx) error {
		var pid string
		if err := tx.QueryRow(f.ctx, `INSERT INTO products (tenant_id, name, code) VALUES ($1, $2, $3) RETURNING id::text`,
			f.tid, name, "P-"+uuid.NewString()[:8]).Scan(&pid); err != nil {
			return err
		}
		_, err := tx.Exec(f.ctx, `INSERT INTO product_variants (tenant_id, product_id, name, sku, price_piasters, stock)
			VALUES ($1, $2::uuid, '', $3, $4, $5)`, f.tid, pid, "S-"+uuid.NewString()[:8], price, stock)
		return err
	})
	if err != nil {
		f.t.Fatal(err)
	}
}

func (f fixture) stock(name string) int {
	var n int
	_ = db.WithTenantTx(f.ctx, f.cases.pool, f.tid, func(tx pgx.Tx) error {
		return tx.QueryRow(f.ctx, `SELECT v.stock FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.tenant_id = $1 AND p.name = $2`, f.tid, name).Scan(&n)
	})
	return n
}

func (f fixture) step(id, action string, in orders.ActionInput) orders.OrderView {
	f.t.Helper()
	v, err := f.orders.RunAction(f.ctx, f.tid, id, action, in, owner)
	if err != nil {
		f.t.Fatalf("%s: %v", action, err)
	}
	return v
}

// shipped makes a cash order for two shirts and takes it to "shipped" (stock held: 3 left).
func (f fixture) shipped() orders.OrderView {
	f.t.Helper()
	o, err := f.orders.Create(f.ctx, f.tid, orders.CreateRequest{
		CustomerName: "محمد", CustomerPhone: "01001234567", CustomerGovernorate: "القاهرة", CustomerAddress: "الدقي",
		Items: []orders.OrderItem{{Name: "قميص", Quantity: 2, UnitPrice: 28000}}, Total: 56000, Carrier: "bosta", CarrierLabel: "بوسطة", PaymentPlan: "cod",
	}, "المالك")
	if err != nil {
		f.t.Fatal(err)
	}
	f.step(o.ID, "confirm", orders.ActionInput{})
	f.step(o.ID, "process", orders.ActionInput{})
	return f.step(o.ID, "ship", orders.ActionInput{Carrier: "bosta", CarrierLabel: "بوسطة"})
}

func shirts(n int, condition string) []ReturnItem {
	return []ReturnItem{{Name: "قميص", Quantity: n, UnitPrice: 28000, Condition: condition}}
}

func TestRefusalThenPiecesArrive(t *testing.T) {
	f := setup(t)
	o := f.shipped()
	c, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "refusal", OrderID: o.ID, Items: shirts(2, "good"),
		FaultBy: "customer", Status: "in_transit"}, Money: MoneyChoices{ShippingCost: amount(4500), Payer: "customer"}}, owner)
	if err != nil {
		t.Fatal(err)
	}
	if c.MoneyStatus != "collect_pending" || c.OrderNumber != o.OrderNumber {
		t.Fatalf("refusal case: %s %s", c.MoneyStatus, c.OrderNumber)
	}
	got, _ := f.orders.Get(f.ctx, f.tid, o.ID)
	if got.DeliveryStatus != "delivery_refused" || f.stock("قميص") != 3 {
		t.Fatalf("after refusal: %s stock %d (pieces come back only on arrival)", got.DeliveryStatus, f.stock("قميص"))
	}
	c, err = f.cases.Receive(f.ctx, f.tid, c.ID, ReceiveRequest{}, owner)
	if err != nil {
		t.Fatal(err)
	}
	got, _ = f.orders.Get(f.ctx, f.tid, o.ID)
	if !c.Received || f.stock("قميص") != 5 || got.StockHeld {
		t.Fatalf("after arrival: received %v stock %d held %v", c.Received, f.stock("قميص"), got.StockHeld)
	}
	c, err = f.cases.Settle(f.ctx, f.tid, c.ID, SettleRequest{Mode: "collect", Channel: "كاش"}, owner)
	if err != nil {
		t.Fatal(err)
	}
	got, _ = f.orders.Get(f.ctx, f.tid, o.ID)
	if c.MoneyStatus != "collected" || got.MoneySummary.Charges != 4500 {
		t.Fatalf("collect: %s charges %v", c.MoneyStatus, got.MoneySummary.Charges)
	}
}

func TestReturnRefundAndNoPieceTwice(t *testing.T) {
	f := setup(t)
	o := f.shipped()
	o = f.step(o.ID, "deliver", orders.ActionInput{})
	if o.PaymentStatus != "collected_by_courier" {
		t.Fatalf("delivered: %s", o.PaymentStatus)
	}
	c, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "return", OrderID: o.ID, Items: shirts(1, "good"),
		FaultBy: "customer", Status: "awaiting"}, Money: MoneyChoices{ShippingCost: amount(3600), Payer: "half"}}, owner)
	if err != nil {
		t.Fatal(err)
	}
	got, _ := f.orders.Get(f.ctx, f.tid, o.ID)
	if c.MoneyStatus != "refund_pending" || got.DeliveryStatus != "partial_return" || got.RefundDue != 26200 || got.NeedsActionReason != "مبلغ 262 ج.م مستحق للعميل." {
		t.Fatalf("return: %s %s due %v %q", c.MoneyStatus, got.DeliveryStatus, got.RefundDue, got.NeedsActionReason)
	}
	// Two more shirts than are left in the order are refused.
	_, err = f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "return", OrderID: o.ID, Items: shirts(2, "good"),
		FaultBy: "customer", Status: "awaiting"}}, owner)
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields["items"] != "قميص: المتبقي في الطلب 1 فقط." {
		t.Fatalf("over-return: %v", err)
	}
	got = f.step(o.ID, "refund", orders.ActionInput{Channel: "فودافون كاش", To: "01001234567"})
	c, _ = f.cases.Get(f.ctx, f.tid, c.ID)
	if c.MoneyStatus != "refunded" || got.RefundDue != 0 || got.MoneySummary.Refunded != 26200 {
		t.Fatalf("after refund: %s due %v refunded %v", c.MoneyStatus, got.RefundDue, got.MoneySummary.Refunded)
	}
}

func TestExchangeCreatesReplacementOrder(t *testing.T) {
	f := setup(t)
	o := f.shipped()
	f.step(o.ID, "deliver", orders.ActionInput{})
	c, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{
		Case: ReturnCase{Type: "exchange", OrderID: o.ID, Items: shirts(1, "good"), FaultBy: "customer",
			Status: "awaiting"},
		Money:        MoneyChoices{ShippingCost: amount(8500), Payer: "fixed", FixedShare: 4000},
		Replacements: []orders.ReplacementItem{{Name: "بنطلون", Quantity: 1, UnitPrice: 40000}},
	}, owner)
	if err != nil {
		t.Fatal(err)
	}
	if c.ExchangeOrderID == "" {
		t.Fatal("exchange must create the replacement order")
	}
	r, _ := f.orders.Get(f.ctx, f.tid, c.ExchangeOrderID)
	// Replacement 400 + share 40 = 440, minus the returned shirt's 280 credit: 160 to collect.
	if r.Total != 44000 || r.MoneySummary.DueOnDelivery != 16000 || r.DeliveryStatus != "confirmed" || !r.StockHeld || f.stock("بنطلون") != 4 {
		t.Fatalf("replacement: total %v due %v %s held %v", r.Total, r.MoneySummary.DueOnDelivery, r.DeliveryStatus, r.StockHeld)
	}
	orig, _ := f.orders.Get(f.ctx, f.tid, o.ID)
	if orig.DeliveryStatus != "exchanged" {
		t.Fatalf("original: %s", orig.DeliveryStatus)
	}
	// The store made the replacement itself: neither order is a repeat of the other.
	if (orig.Flags != nil && len(orig.Flags.DuplicateOf) > 0) || (r.Flags != nil && len(r.Flags.DuplicateOf) > 0) {
		t.Fatalf("an exchange is no duplicate: %+v %+v", orig.Flags, r.Flags)
	}
	last := orig.History[len(orig.History)-1]
	if last.Text != "أُنشئ طلب الاستبدال "+r.OrderNumber {
		t.Fatalf("link line: %q", last.Text)
	}
}

func TestRefusalBlockedBeforeShipping(t *testing.T) {
	f := setup(t)
	o, err := f.orders.Create(f.ctx, f.tid, orders.CreateRequest{
		CustomerName: "سارة", CustomerPhone: "01112345678", CustomerGovernorate: "الجيزة", CustomerAddress: "الهرم",
		Items: []orders.OrderItem{{Name: "قميص", Quantity: 1, UnitPrice: 28000}}, Total: 28000, Carrier: "bosta", PaymentPlan: "cod",
	}, "المالك")
	if err != nil {
		t.Fatal(err)
	}
	_, err = f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "refusal", OrderID: o.ID, Items: shirts(1, "good"), FaultBy: "customer", Status: "awaiting"}}, owner)
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields["type"] != "رفض الاستلام يكون بعد خروج الشحنة. الطلب الآن «جديد»، ويمكنك إلغاؤه من صفحة الطلب." {
		t.Fatalf("refusal before shipping: %v", err)
	}
}

// The return window sends choices; the money is the server's: a paid amount above the order's
// ledger, a settled money status or a share sent in the case are all ignored, and the quote gives
// the same numbers the case is saved with.
func TestCaseMoneyFromServer(t *testing.T) {
	f := setup(t)
	o := f.shipped()
	f.step(o.ID, "deliver", orders.ActionInput{})
	req := RegisterRequest{Case: ReturnCase{Type: "return", OrderID: o.ID, Items: shirts(1, "good"), FaultBy: "customer", Status: "awaiting",
		PaidByCustomer: 99999999, CustomerShare: 0, ShippingCost: 1, MoneyStatus: "refunded"},
		Money: MoneyChoices{ShippingCost: amount(3600), Payer: "half", PaidOverride: amount(99999999)}}

	q, errs, err := f.cases.Quote(f.ctx, f.tid, QuoteRequest{RegisterRequest: req})
	if err != nil || len(errs) != 0 {
		t.Fatalf("quote: %v %v", err, errs)
	}
	if q.Paid != 28000 || q.CustomerShare != 1800 || q.Balance != 26200 || q.MoneyStatus != "refund_pending" {
		t.Fatalf("quote money: %+v", q)
	}
	c, err := f.cases.Register(f.ctx, f.tid, req, owner)
	if err != nil {
		t.Fatal(err)
	}
	if c.PaidByCustomer != q.Paid || c.CustomerShare != q.CustomerShare || c.ShippingCost != 3600 || c.MoneyStatus != "refund_pending" {
		t.Fatalf("saved: paid %v share %v cost %v %s", c.PaidByCustomer, c.CustomerShare, c.ShippingCost, c.MoneyStatus)
	}

	// Editing keeps what the customer paid; a typed share above the cost is refused.
	edit, _, err := f.cases.Quote(f.ctx, f.tid, QuoteRequest{RegisterRequest: RegisterRequest{Case: ReturnCase{Items: shirts(1, "good"), FaultBy: "customer"},
		Money: MoneyChoices{ShippingCost: amount(3600), Payer: "customer"}}, EditID: c.ID})
	if err != nil || edit.Paid != 28000 || edit.Balance != 24400 {
		t.Fatalf("edit quote: %+v %v", edit, err)
	}
	_, errs, _ = f.cases.Quote(f.ctx, f.tid, QuoteRequest{RegisterRequest: RegisterRequest{Case: ReturnCase{Items: shirts(1, "good"), FaultBy: "customer"},
		Money: MoneyChoices{ShippingCost: amount(3600), Payer: "fixed", FixedShare: 5000}}, EditID: c.ID})
	if errs["share"] == "" {
		t.Fatalf("share above the cost: %v", errs)
	}
}

// The returns list is filtered, counted, summed and paged on the server.
func TestListPage(t *testing.T) {
	f := setup(t)
	refusal := f.shipped()
	returned := f.shipped()
	f.step(returned.ID, "deliver", orders.ActionInput{})
	if _, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "refusal", OrderID: refusal.ID, Items: shirts(2, "good"),
		FaultBy: "customer", Status: "in_transit"}, Money: MoneyChoices{ShippingCost: amount(4500), Payer: "customer"}}, owner); err != nil {
		t.Fatal(err)
	}
	if _, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "return", OrderID: returned.ID, Items: shirts(1, "good"),
		FaultBy: "store", Status: "awaiting"}, Money: MoneyChoices{ShippingCost: amount(3600), Payer: "store"}}, owner); err != nil {
		t.Fatal(err)
	}
	list := func(q string) Page {
		t.Helper()
		v, _ := url.ParseQuery(q)
		p, err := f.cases.ListPage(f.ctx, f.tid, ParseListParams(v))
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	all := list("")
	if all.Total != 2 || all.TabCounts["all"] != 2 || all.TabCounts[AttentionTab] != 2 || all.TabCounts["in_transit"] != 1 || all.TabCounts["awaiting"] != 1 {
		t.Fatalf("all: total %d counts %v", all.Total, all.TabCounts)
	}
	// Refusal: the customer owes 45; return: the store owes the 280 paid for the shirt.
	if all.Summary.Shipping != 8100 || all.Summary.CustomerShare != 4500 || all.Summary.OwedByCustomers != 4500 || all.Summary.OwedToCustomers != 28000 {
		t.Fatalf("summary: %+v", all.Summary)
	}
	if all.Cases[0].Type != "return" || all.Cases[0].AttentionReason != "مبلغ مستحق للعميل" {
		t.Fatalf("newest first with its reason: %s %q", all.Cases[0].Type, all.Cases[0].AttentionReason)
	}
	if p := list("type=refusal"); p.Total != 1 || p.Cases[0].Type != "refusal" || p.TabCounts["all"] != 2 /* counters cover every case */ {
		t.Fatalf("type filter: %d %v", p.Total, p.TabCounts)
	}
	if p := list("fault=store&money=refund_pending"); p.Total != 1 || p.Cases[0].Type != "return" {
		t.Fatalf("fault and money: %d", p.Total)
	}
	if p := list("tab=in_transit"); p.Total != 1 || p.TabCounts["all"] != 2 || p.Summary.Shipping != 4500 {
		t.Fatalf("tab: %d %v %+v", p.Total, p.TabCounts, p.Summary)
	}
	if p := list("search=" + url.QueryEscape(returned.OrderNumber)); p.Total != 1 || p.Cases[0].OrderNumber != returned.OrderNumber {
		t.Fatalf("search by order: %d", p.Total)
	}
	if p := list("limit=1&page=2"); p.Total != 2 || len(p.Cases) != 1 || p.Cases[0].Type != "refusal" {
		t.Fatalf("second page: %d %d", p.Total, len(p.Cases))
	}
	if cases, err := f.cases.ForOrder(f.ctx, f.tid, returned.ID); err != nil || len(cases) != 1 {
		t.Fatalf("cases of one order: %d %v", len(cases), err)
	}
}

// Money a settle step closed stays closed when the pieces arrive: receiving them never reopens a
// waived or carried amount (receive kept only refunded and collected before).
func TestSettledMoneyStaysWhenPiecesArrive(t *testing.T) {
	f := setup(t)
	o := f.shipped()
	c, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "refusal", OrderID: o.ID, Items: shirts(2, "good"),
		FaultBy: "customer", Status: "in_transit"}, Money: MoneyChoices{ShippingCost: amount(4500), Payer: "customer"}}, owner)
	if err != nil {
		t.Fatal(err)
	}
	if c.MoneyStatus != "collect_pending" {
		t.Fatalf("refusal: %s", c.MoneyStatus)
	}
	c, err = f.cases.Settle(f.ctx, f.tid, c.ID, SettleRequest{Mode: "waive"}, owner)
	if err != nil {
		t.Fatal(err)
	}
	c, err = f.cases.Receive(f.ctx, f.tid, c.ID, ReceiveRequest{}, owner)
	if err != nil {
		t.Fatal(err)
	}
	if c.MoneyStatus != "waived" || !c.Received {
		t.Fatalf("receive reopened the waived amount: %s received %v", c.MoneyStatus, c.Received)
	}
}

// A case registered with its pieces already here receives them now, whatever the request's
// received flag says: the flag is the server's, and a status of received with nothing moved
// would be a record that lies about the stock.
func TestRegisterReceivesPiecesMarkedHere(t *testing.T) {
	f := setup(t)
	o := f.shipped()
	c, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "refusal", OrderID: o.ID, Items: shirts(2, "good"),
		FaultBy: "customer", Status: "received", Received: true}, Money: MoneyChoices{ShippingCost: amount(4500), Payer: "customer"}}, owner)
	if err != nil {
		t.Fatal(err)
	}
	got, _ := f.orders.Get(f.ctx, f.tid, o.ID)
	if !c.Received || f.stock("قميص") != 5 || got.StockHeld {
		t.Fatalf("pieces marked here must move now: received %v stock %d held %v", c.Received, f.stock("قميص"), got.StockHeld)
	}
}

// The case's day and the damaged record's day are the store's Cairo day: between midnight and
// two in the morning Cairo the UTC day is still yesterday's.
func TestDaysAreCairoDays(t *testing.T) {
	f := setup(t)
	o := f.shipped()
	f.step(o.ID, "deliver", orders.ActionInput{})
	// 22:30 UTC is already the next day in Cairo.
	f.cases.now = func() time.Time { return time.Date(2026, 12, 1, 22, 30, 0, 0, time.UTC) }
	c, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "return", OrderID: o.ID, Items: shirts(1, "customer_damaged"),
		FaultBy: "customer", Status: "received"}, Money: MoneyChoices{Payer: "customer"}}, owner)
	if err != nil {
		t.Fatal(err)
	}
	if c.Date != "2026-12-02" {
		t.Fatalf("case date: %s", c.Date)
	}
	var day string
	err = db.WithTenantTx(f.ctx, f.cases.pool, f.tid, func(tx pgx.Tx) error {
		return tx.QueryRow(f.ctx, `SELECT item_date::text FROM damaged_items WHERE tenant_id = $1 AND return_id = coco_uuid($2)`, f.tid, c.ID).Scan(&day)
	})
	if err != nil {
		t.Fatal(err)
	}
	if day != "2026-12-02" {
		t.Fatalf("damaged day: %s", day)
	}
}

// The type is the case's identity: an edit never flips a return into a refusal, which would
// un-count its pieces and let them be returned again.
func TestUpdateKeepsTheCaseType(t *testing.T) {
	f := setup(t)
	o := f.shipped()
	f.step(o.ID, "deliver", orders.ActionInput{})
	c, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "return", OrderID: o.ID, Items: shirts(1, "good"),
		FaultBy: "customer", Status: "awaiting"}}, owner)
	if err != nil {
		t.Fatal(err)
	}
	saved, err := f.cases.Update(f.ctx, f.tid, c.ID, ReturnCase{Type: "refusal", Items: shirts(1, "good"),
		FaultBy: "customer", Status: "awaiting"}, owner)
	if err != nil {
		t.Fatal(err)
	}
	if saved.Type != "return" {
		t.Fatalf("the type must stay: %s", saved.Type)
	}
	// The order holds 2 pieces and 1 is already on the case: 2 more would be 3, one too many.
	_, err = f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "return", OrderID: o.ID, Items: shirts(2, "good"),
		FaultBy: "customer", Status: "awaiting"}}, owner)
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields["items"] == "" {
		t.Fatalf("the pieces must not be returned twice: %v", err)
	}
}

// The inspection list is checked like the register window's, and a typed surcharge is never
// negative (a negative one would raise what the store owes the customer).
func TestReceiveGuardsTheInspectionWindow(t *testing.T) {
	f := setup(t)
	o := f.shipped()
	f.step(o.ID, "deliver", orders.ActionInput{})
	c, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "return", OrderID: o.ID, Items: shirts(1, "good"),
		FaultBy: "customer", Status: "in_transit"}, Money: MoneyChoices{Payer: "customer"}}, owner)
	if err != nil {
		t.Fatal(err)
	}
	_, err = f.cases.Receive(f.ctx, f.tid, c.ID, ReceiveRequest{Items: shirts(0, "good")}, owner)
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields["items"] == "" {
		t.Fatalf("a quantity below one must be refused: %v", err)
	}
	c, err = f.cases.Receive(f.ctx, f.tid, c.ID, ReceiveRequest{Items: shirts(1, "customer_damaged"), Surcharge: -5000}, owner)
	if err != nil {
		t.Fatal(err)
	}
	if c.Surcharge != 0 {
		t.Fatalf("a negative surcharge must be refused: %v", c.Surcharge)
	}
}

// A case registered by mistake is deleted: the order, the customer's record and the cash the courier
// must collect are what they were before it.
func TestDeleteTakesTheCaseBack(t *testing.T) {
	f := setup(t)
	record := func() (refused, returned, open, lines int) {
		if err := db.WithTenantTx(f.ctx, f.cases.pool, f.tid, func(tx pgx.Tx) error {
			return tx.QueryRow(f.ctx, `SELECT refused_orders, returned_orders, open_orders,
				(SELECT COUNT(*) FROM collections WHERE tenant_id = $1 AND status = 'out_for_delivery' AND amount_piasters = 56000)
				FROM customers WHERE tenant_id = $1`, f.tid).Scan(&refused, &returned, &open, &lines)
		}); err != nil {
			t.Fatal(err)
		}
		return
	}
	o := f.shipped()
	c, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "refusal", OrderID: o.ID, Items: shirts(2, "good"),
		FaultBy: "customer", Status: "in_transit"}}, owner)
	if err != nil {
		t.Fatal(err)
	}
	if refused, _, open, lines := record(); refused != 1 || open != 0 || lines != 0 {
		t.Fatalf("after the refusal: refused %d open %d lines %d", refused, open, lines)
	}
	if err := f.cases.Delete(f.ctx, f.tid, c.ID, owner); err != nil {
		t.Fatal(err)
	}
	got, _ := f.orders.Get(f.ctx, f.tid, o.ID)
	if refused, _, open, lines := record(); got.DeliveryStatus != "shipped" || !got.StockHeld || refused != 0 || open != 1 || lines != 1 {
		t.Fatalf("after deleting the refusal: %s held %v refused %d open %d lines %d", got.DeliveryStatus, got.StockHeld, refused, open, lines)
	}

	f.step(o.ID, "deliver", orders.ActionInput{})
	var ids []string
	for range 2 {
		c, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "return", OrderID: o.ID, Items: shirts(1, "good"),
			FaultBy: "customer", Status: "awaiting"}}, owner)
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, c.ID)
	}
	for i, want := range []string{"partial_return", "delivered"} {
		if err := f.cases.Delete(f.ctx, f.tid, ids[i], owner); err != nil {
			t.Fatal(err)
		}
		got, _ = f.orders.Get(f.ctx, f.tid, o.ID)
		if _, returned, _, _ := record(); got.DeliveryStatus != want || returned != 1-i {
			t.Fatalf("after deleting return %d: %s returned %d, want %s", i+1, got.DeliveryStatus, returned, want)
		}
	}
}

// accounts is what each shipping company's account was charged.
type accounts map[string]money.Piasters

func (accounts) Quote(context.Context, pgx.Tx, uuid.UUID, string, string, string, money.Piasters) (orders.CarrierQuote, error) {
	return orders.CarrierQuote{Billing: "invoice"}, nil
}

func (a accounts) Charge(_ context.Context, _ pgx.Tx, _ uuid.UUID, carrier string, cost money.Piasters) (string, bool, error) {
	a[carrier] += cost
	return "", cost != 0, nil
}

// An order refused twice, by two companies: deleting the first refusal gives its own company the trip
// back and corrects the customer, and never undoes the second one.
func TestDeleteOldRefusal(t *testing.T) {
	f := setup(t)
	billed := accounts{}
	f.orders.SetCarrierBilling(billed)
	refuse := func(id string) ReturnCase {
		c, err := f.cases.Register(f.ctx, f.tid, RegisterRequest{Case: ReturnCase{Type: "refusal", OrderID: id, Items: shirts(2, "good"),
			FaultBy: "store", Status: "in_transit"}, Money: MoneyChoices{ShippingCost: amount(6000), Payer: "store"}}, owner)
		if err != nil {
			t.Fatal(err)
		}
		return c
	}
	o := f.shipped()
	first := refuse(o.ID)
	f.step(o.ID, "reopen", orders.ActionInput{Reason: "رجع العميل"})
	f.step(o.ID, "confirm", orders.ActionInput{})
	f.step(o.ID, "process", orders.ActionInput{})
	f.step(o.ID, "ship", orders.ActionInput{Carrier: "aramex", CarrierLabel: "أرامكس"})
	second := refuse(o.ID)
	if billed["bosta"] != 6000 || billed["aramex"] != 6000 {
		t.Fatalf("trips charged: %v", billed)
	}
	if err := f.cases.Delete(f.ctx, f.tid, first.ID, owner); err != nil {
		t.Fatal(err)
	}
	if got, _ := f.orders.Get(f.ctx, f.tid, o.ID); got.DeliveryStatus != "delivery_refused" || got.StockHeld || billed["bosta"] != 0 || billed["aramex"] != 6000 {
		t.Fatalf("after the old refusal: %s held %v %v", got.DeliveryStatus, got.StockHeld, billed)
	}
	if err := f.cases.Delete(f.ctx, f.tid, second.ID, owner); err != nil {
		t.Fatal(err)
	}
	if got, _ := f.orders.Get(f.ctx, f.tid, o.ID); got.DeliveryStatus != "shipped" || !got.StockHeld || billed["aramex"] != 0 {
		t.Fatalf("after the last refusal: %s held %v %v", got.DeliveryStatus, got.StockHeld, billed)
	}
}

// Two cases of one order deleted at the same moment (the bulk delete) see each other, and an exchange
// that stays keeps the order exchanged.
func TestDeleteCasesTogether(t *testing.T) {
	f := setup(t)
	register := func(id, kind string) string {
		req := RegisterRequest{Case: ReturnCase{Type: kind, OrderID: id, Items: shirts(1, "good"), FaultBy: "store", Status: "awaiting"},
			Money: MoneyChoices{ShippingCost: amount(0), Payer: "store"}}
		if kind == "exchange" {
			req.Replacements = []orders.ReplacementItem{{Name: "بنطلون", Quantity: 1, UnitPrice: 40000}}
		}
		c, err := f.cases.Register(f.ctx, f.tid, req, owner)
		if err != nil {
			t.Fatal(err)
		}
		return c.ID
	}
	o := f.shipped()
	f.step(o.ID, "deliver", orders.ActionInput{})
	a, b := register(o.ID, "return"), register(o.ID, "return")
	done := make(chan error, 2)
	for _, id := range []string{a, b} {
		go func() { done <- f.cases.Delete(f.ctx, f.tid, id, owner) }()
	}
	for range 2 {
		if err := <-done; err != nil {
			t.Fatal(err)
		}
	}
	if got, _ := f.orders.Get(f.ctx, f.tid, o.ID); got.DeliveryStatus != "delivered" {
		t.Fatalf("both returns deleted: %s", got.DeliveryStatus)
	}
	back := register(o.ID, "return")
	register(o.ID, "exchange")
	if err := f.cases.Delete(f.ctx, f.tid, back, owner); err != nil {
		t.Fatal(err)
	}
	if got, _ := f.orders.Get(f.ctx, f.tid, o.ID); got.DeliveryStatus != "exchanged" {
		t.Fatalf("the exchange stays: %s", got.DeliveryStatus)
	}
}
