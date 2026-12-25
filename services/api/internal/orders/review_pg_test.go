package orders

import (
	"context"
	"net/url"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// storeOrder places a cash order the way the store's checkout does.
func storeOrder(t *testing.T, s *Store, tid uuid.UUID, phone, product, code string) OrderView {
	t.Helper()
	v, err := s.Create(context.Background(), tid, CreateRequest{
		Channel: "store", CustomerName: "منى علي", CustomerPhone: phone, CustomerGovernorate: "القاهرة", CustomerAddress: "الدقي",
		Items: []OrderItem{{Name: product, Quantity: 1, UnitPrice: 20000}}, Total: 25000, ShippingFee: 5000,
		Carrier: "bosta", CarrierLabel: "بوسطة", PaymentPlan: "cod", DiscountCode: code,
	}, "المتجر")
	if err != nil {
		t.Fatalf("store order: %v", err)
	}
	return v
}

func scanOne(t *testing.T, s *Store, tid uuid.UUID, dst any, sql string, args ...any) {
	t.Helper()
	ctx := context.Background()
	if err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, sql, append([]any{tid}, args...)...).Scan(dst)
	}); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

// The second copy of a store order is held: no message, out of the lists and counts, and only the
// review steps open. Different products, or an order made in the dashboard, go on as always.
func TestDuplicateIsHeld(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 10)
	addProduct(t, s, tid, "حذاء", 10)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "callAbove": 1000}`)
	ctx := context.Background()

	first := storeOrder(t, s, tid, "01012345601", "حقيبة", "")
	other := storeOrder(t, s, tid, "01012345601", "حذاء", "")
	second := storeOrder(t, s, tid, "01012345601", "حقيبة", "")
	if first.StatusView == UnderReview || other.StatusView == UnderReview {
		t.Fatalf("first %s other %s must go on", first.StatusView, other.StatusView)
	}
	if second.StatusView != UnderReview || second.Review == nil || second.Review.DuplicateOf != first.ID || second.Review.ReleaseAt == "" {
		t.Fatalf("second copy: %s %+v", second.StatusView, second.Review)
	}
	if n := outboxCount(t, s, tid, "confirmation"); n != 2 {
		t.Fatalf("confirmation messages %d, want 2", n)
	}
	if got := ids(second.Actions); len(got) != 3 || got[0] != "release" || got[1] != "mark_fake" || got[2] != "drop_duplicate" {
		t.Fatalf("steps of a held order: %v", got)
	}
	if _, err := s.RunAction(ctx, tid, second.ID, "confirm", ActionInput{}, owner); err == nil {
		t.Fatal("a held order was confirmed without a decision")
	}
	if _, err := s.RunAction(ctx, tid, first.ID, "release", ActionInput{}, owner); err == nil {
		t.Fatal("release ran on an order that is not held")
	}

	list := func(q string) Page {
		v, _ := url.ParseQuery(q)
		p, err := s.List(ctx, tid, ParseListParams(v, time.Now(), s.loc))
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	if p := list(""); p.Total != 2 || len(p.Orders) != 2 || p.TabCounts["all"] != 2 {
		t.Errorf("orders list: total %d rows %d all %d", p.Total, len(p.Orders), p.TabCounts["all"])
	}
	if p := list("search=" + second.OrderNumber); p.Total != 1 {
		t.Errorf("search must still find the held order: %d", p.Total)
	}
	if p := list("review=duplicate"); p.Total != 1 || p.TabCounts["duplicate"] != 1 || p.TabCounts["waiting"] != 1 {
		t.Errorf("review list: %d %v", p.Total, p.TabCounts)
	}

	// The first order is gone: dropping the copy would leave the customer with nothing.
	run(t, s, tid, first.ID, "cancel", ActionInput{Reason: "خطأ"})
	if _, err := s.RunAction(ctx, tid, second.ID, "drop_duplicate", ActionInput{}, owner); err == nil {
		t.Fatal("the customer's only order was dropped")
	}
	third := storeOrder(t, s, tid, "01012345601", "حقيبة", "")
	v := run(t, s, tid, second.ID, "release", ActionInput{})
	if v.StatusView != "awaiting_confirmation" || outboxCount(t, s, tid, "confirmation") != 3 {
		t.Fatalf("released: %s", v.StatusView)
	}
	if p := list("review=done"); p.Total != 1 || list("").Total != 3 {
		t.Errorf("after release: done %d", p.Total)
	}
	// Another copy stands, so the third one may go even though the very first is cancelled.
	if v := run(t, s, tid, third.ID, "drop_duplicate", ActionInput{}); v.DeliveryStatus != "cancelled_before_ship" {
		t.Errorf("third copy: %s", v.DeliveryStatus)
	}
}

// A customer with a good record and a store that turned the check off are never held.
func TestReviewNeverHolds(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 20)
	ctx := context.Background()
	phone := "01012345602"
	for range 3 {
		o := newCodOrder(t, s, tid, "حقيبة", 1)
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `UPDATE orders SET customer_phone = $3, delivery_status = 'delivered' WHERE tenant_id = $1 AND id = $2::uuid`, tid, o.ID, phone)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	if v := storeOrder(t, s, tid, phone, "حقيبة", ""); v.StatusView == UnderReview {
		t.Errorf("a trusted customer was held (%s)", v.CustomerTier)
	}
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE store_settings SET order_flow = '{"reviewOn": false}' WHERE tenant_id = $1`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	storeOrder(t, s, tid, "01012345603", "حقيبة", "")
	if v := storeOrder(t, s, tid, "01012345603", "حقيبة", ""); v.StatusView == UnderReview {
		t.Error("held while the check is off")
	}
}

// A fake order is cancelled, counts nowhere, gives its code back and can block the customer.
func TestMarkFake(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 10)
	ctx := context.Background()
	phone := "01012345604"
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO discounts (tenant_id, code, type, value) VALUES ($1, 'SAVE', 'fixed', 1000)`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	storeOrder(t, s, tid, phone, "حقيبة", "SAVE")
	held := storeOrder(t, s, tid, phone, "حقيبة", "SAVE")
	var used, outcomes, stock int
	scanOne(t, s, tid, &used, `SELECT used FROM discounts WHERE tenant_id = $1`)
	if held.StatusView != UnderReview || used != 2 {
		t.Fatalf("held %s, code used %d", held.StatusView, used)
	}
	stock = stockOf(t, s, tid, "حقيبة")
	v := run(t, s, tid, held.ID, "mark_fake", ActionInput{Block: true})
	scanOne(t, s, tid, &used, `SELECT used FROM discounts WHERE tenant_id = $1`)
	scanOne(t, s, tid, &outcomes, `SELECT COUNT(*) FROM phone_outcomes WHERE tenant_id = $1 AND order_id = $2::uuid`, held.ID)
	var blocked, uncounted bool
	scanOne(t, s, tid, &blocked, `SELECT blocked FROM customers WHERE tenant_id = $1 AND phone_digits = $2`, phone)
	scanOne(t, s, tid, &uncounted, `SELECT uncounted FROM orders WHERE tenant_id = $1 AND id = $2::uuid`, held.ID)
	if v.DeliveryStatus != "cancelled_before_ship" || used != 1 || outcomes != 0 || !blocked || !uncounted || stockOf(t, s, tid, "حقيبة") != stock {
		t.Fatalf("fake: %s used %d outcomes %d blocked %v uncounted %v", v.DeliveryStatus, used, outcomes, blocked, uncounted)
	}
	v = run(t, s, tid, held.ID, "reopen", ActionInput{Reason: "طلب حقيقي"})
	scanOne(t, s, tid, &used, `SELECT used FROM discounts WHERE tenant_id = $1`)
	if v.StatusView == UnderReview || v.Review.State != reviewReleased || used != 2 {
		t.Fatalf("reopened: %s %+v used %d", v.StatusView, v.Review, used)
	}
}

// Nobody waits for ever: the sweep releases a held order once its time ends, not before.
func TestHeldOrderReleasesItself(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 10)
	ctx := context.Background()
	storeOrder(t, s, tid, "01012345605", "حقيبة", "")
	held := storeOrder(t, s, tid, "01012345605", "حقيبة", "")
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if v, _ := s.Get(ctx, tid, held.ID); v.StatusView != UnderReview {
		t.Fatalf("released too early: %s", v.StatusView)
	}
	s.now = func() time.Time { return time.Now().Add(3 * time.Hour) }
	if err := s.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if v, _ := s.Get(ctx, tid, held.ID); v.StatusView != "new" || v.Review.State != reviewReleased {
		t.Fatalf("after its time: %s %+v", v.StatusView, v.Review)
	}
}
