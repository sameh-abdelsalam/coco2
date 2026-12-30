package orders

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/platform/testdb"
)

// Order steps against a real PostgreSQL. Skipped without TEST_DATABASE_URL.

var owner = Actor{Name: "المالك"}

// addProduct puts one product with one variant and its stock in the catalog.
func addProduct(t *testing.T, s *Store, tid uuid.UUID, name string, stock int) {
	t.Helper()
	ctx := context.Background()
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var pid string
		if err := tx.QueryRow(ctx, `INSERT INTO products (tenant_id, name, code, has_variants) VALUES ($1, $2, $3, false) RETURNING id::text`,
			tid, name, "P-"+uuid.NewString()[:8]).Scan(&pid); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO product_variants (tenant_id, product_id, name, sku, price_piasters, stock)
			VALUES ($1, $2::uuid, '', $3, 20000, $4)`, tid, pid, "sku-"+uuid.NewString()[:8], stock)
		return err
	})
	if err != nil {
		t.Fatalf("add product: %v", err)
	}
}

func stockOf(t *testing.T, s *Store, tid uuid.UUID, name string) int {
	t.Helper()
	var n int
	ctx := context.Background()
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT v.stock FROM product_variants v JOIN products p ON p.id = v.product_id
			WHERE p.tenant_id = $1 AND p.name = $2`, tid, name).Scan(&n)
	})
	if err != nil {
		t.Fatalf("stock: %v", err)
	}
	return n
}

func newCodOrder(t *testing.T, s *Store, tid uuid.UUID, product string, qty int) OrderView {
	t.Helper()
	v, err := s.Create(context.Background(), tid, CreateRequest{
		CustomerName: "منى", CustomerPhone: "01012345678", CustomerGovernorate: "القاهرة", CustomerAddress: "الدقي",
		Items: []OrderItem{{Name: product, Quantity: qty, UnitPrice: 20000}}, Total: 20000*1 + 5000, ShippingFee: 5000,
		Carrier: "bosta", CarrierLabel: "بوسطة", PaymentPlan: "cod",
	}, "المالك")
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	return v
}

func run(t *testing.T, s *Store, tid uuid.UUID, id, action string, in ActionInput) OrderView {
	t.Helper()
	v, err := s.RunAction(context.Background(), tid, id, action, in, owner)
	if err != nil {
		t.Fatalf("%s: %v", action, err)
	}
	return v
}

func TestFullDeliveryLifecycle(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 5)
	o := newCodOrder(t, s, tid, "حقيبة", 1)
	if o.StatusView != "new" || o.NeedsActionReason != "" || o.Confirmation == nil || o.Confirmation.State != "manual" {
		t.Fatalf("new order should wait for the merchant: %q %+v", o.NeedsActionReason, o.Confirmation)
	}

	o = run(t, s, tid, o.ID, "confirm", ActionInput{})
	if o.StatusView != "confirmed_manual" || !o.StockHeld || stockOf(t, s, tid, "حقيبة") != 4 {
		t.Fatalf("after confirm: %s held=%v stock=%d", o.StatusView, o.StockHeld, stockOf(t, s, tid, "حقيبة"))
	}
	o = run(t, s, tid, o.ID, "process", ActionInput{})
	o = run(t, s, tid, o.ID, "ship", ActionInput{Carrier: "bosta", CarrierLabel: "بوسطة", TrackingNumber: "BS-1"})
	if o.StatusView != "shipped" || o.TrackingNumber != "BS-1" {
		t.Fatalf("after ship: %s %s", o.StatusView, o.TrackingNumber)
	}
	var lines int
	_ = db.WithTenantTx(context.Background(), pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT COUNT(*) FROM collections WHERE order_id::text = $1 AND status = 'out_for_delivery'`, o.ID).Scan(&lines)
	})
	if lines != 1 {
		t.Fatalf("ship should open one collection line, got %d", lines)
	}

	short := 200.0
	if _, err := s.RunAction(context.Background(), tid, o.ID, "deliver", ActionInput{Collected: &short}, owner); err == nil {
		t.Fatal("collecting less without a reason must be refused")
	}
	o = run(t, s, tid, o.ID, "deliver", ActionInput{})
	if o.StatusView != "delivered" || o.PaymentStatus != "collected_by_courier" || o.MoneySummary.HeldByCarrier != 25000 {
		t.Fatalf("after deliver: %s %s held %v", o.StatusView, o.PaymentStatus, o.MoneySummary.HeldByCarrier)
	}
	// Each step wrote its line; delivering also logged the payment change.
	if n := len(o.History); n < 5 {
		t.Fatalf("history has %d lines", n)
	}
}

func TestConfirmRefusesShortStockAndCancelReleases(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "عباية", 1)
	o := newCodOrder(t, s, tid, "عباية", 2)

	_, err := s.RunAction(context.Background(), tid, o.ID, "confirm", ActionInput{}, owner)
	var se *StepError
	if !errors.As(err, &se) || se.Message != "المخزون لا يكفي: عباية: المتاح 1 والمطلوب 2" {
		t.Fatalf("want the shortage message, got %v", err)
	}
	o = run(t, s, tid, o.ID, "confirm", ActionInput{AllowShortage: true})
	if o.StockHeld || stockOf(t, s, tid, "عباية") != 1 {
		t.Fatalf("confirming without stock must not hold it")
	}

	addProduct(t, s, tid, "شنطة", 3)
	p := newCodOrder(t, s, tid, "شنطة", 2)
	run(t, s, tid, p.ID, "confirm", ActionInput{})
	if stockOf(t, s, tid, "شنطة") != 1 {
		t.Fatal("confirm should hold 2 pieces")
	}
	if _, err := s.RunAction(context.Background(), tid, p.ID, "cancel", ActionInput{}, owner); err == nil {
		t.Fatal("cancel without a reason must be refused")
	}
	p = run(t, s, tid, p.ID, "cancel", ActionInput{Reason: "العميل غيّر رأيه"})
	if p.StatusView != "cancelled_manual" || stockOf(t, s, tid, "شنطة") != 3 {
		t.Fatalf("after cancel: %s stock %d", p.StatusView, stockOf(t, s, tid, "شنطة"))
	}
}

func TestWalletTransferThenSwitchToCash(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	req := CreateRequest{
		CustomerName: "هالة", CustomerPhone: "01512345678", CustomerGovernorate: "الإسكندرية", CustomerAddress: "سموحة",
		Items: []OrderItem{{Name: "ساعة", Quantity: 1, UnitPrice: 50000}}, Total: 50000, Carrier: "bosta", PaymentPlan: "wallet",
	}
	req.Transfer = &TransferInput{Channel: "vodafone_cash"}
	o, err := s.Create(context.Background(), tid, req, "المالك")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.RunAction(context.Background(), tid, o.ID, "confirm", ActionInput{}, owner); err == nil {
		t.Fatal("confirm must be blocked while the transfer has not arrived")
	}
	// Only the exact amount owed confirms a transfer (owner, 2026-11-30).
	if _, err := s.RunAction(context.Background(), tid, o.ID, "confirm_transfer", ActionInput{Amount: 200, Reference: "VF-1"}, owner); err == nil {
		t.Fatal("a partial amount must be refused")
	}
	o = run(t, s, tid, o.ID, "confirm_transfer", ActionInput{Amount: 500, Reference: "VF-1"})
	if o.MoneySummary.PrepaidMissing != 0 {
		t.Fatalf("full transfer: missing %v", o.MoneySummary.PrepaidMissing)
	}
}

func TestRefundAfterCancellingPaidOrder(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	req := CreateRequest{
		CustomerName: "رنا", CustomerPhone: "01212345678", CustomerGovernorate: "الجيزة", CustomerAddress: "المهندسين",
		Items: []OrderItem{{Name: "فستان", Quantity: 1, UnitPrice: 40000}}, Total: 40000, Carrier: "bosta", PaymentPlan: "wallet",
	}
	req.Transfer = &TransferInput{Channel: "instapay", Arrived: true, Reference: "IP-9"}
	o, err := s.Create(context.Background(), tid, req, "المالك")
	if err != nil {
		t.Fatal(err)
	}
	if o.PaymentStatus != "paid" {
		t.Fatalf("arrived transfer: %s", o.PaymentStatus)
	}
	o = run(t, s, tid, o.ID, "cancel", ActionInput{Reason: "نفد المنتج"})
	if o.RefundDue != 40000 || o.NeedsActionReason != "مبلغ 400 ج.م مستحق للعميل." || o.StatusView != "action_needed" {
		t.Fatalf("cancelled paid order owes 400: due %v reason %q", o.RefundDue, o.NeedsActionReason)
	}
	o = run(t, s, tid, o.ID, "refund", ActionInput{Channel: "انستا باي", To: "01212345678", Reference: "R-1"})
	if o.PaymentStatus != "refunded" || o.RefundDue != 0 {
		t.Fatalf("after refund: %s due %v", o.PaymentStatus, o.RefundDue)
	}
}

func TestBulkSkipsWithReasons(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "قلم", 10)
	a := newCodOrder(t, s, tid, "قلم", 1)
	b := newCodOrder(t, s, tid, "قلم", 1)
	run(t, s, tid, b.ID, "confirm", ActionInput{})

	res, err := s.RunBulk(context.Background(), tid, []string{a.ID, b.ID}, "confirm", ActionInput{}, owner)
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Succeeded) != 1 || len(res.Skipped) != 1 || res.Skipped[0].Reason != "الطلب «تم التأكيد يدويًا»، و«تأكيد الطلب» غير متاح له." {
		t.Fatalf("bulk confirm: %+v", res)
	}
	res, err = s.RunBulkShip(context.Background(), tid, []string{a.ID}, "bosta", "بوسطة", owner)
	if err != nil || len(res.Skipped) != 1 {
		t.Fatalf("only orders being prepared can ship: %+v %v", res, err)
	}
}

// A transaction number that already confirmed another order never confirms a second one from the
// create page too (audit A19: the check lived only in the manual confirm step).
func TestCreateRefusesUsedTransferReference(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	req := CreateRequest{
		CustomerName: "هالة", CustomerPhone: "01512345678", CustomerGovernorate: "الإسكندرية", CustomerAddress: "سموحة",
		Items: []OrderItem{{Name: "ساعة", Quantity: 1, UnitPrice: 50000}}, Total: 50000, Carrier: "bosta", PaymentPlan: "wallet",
	}
	req.Transfer = &TransferInput{Channel: "instapay", Arrived: true, Reference: "IP-100"}
	if _, err := s.Create(context.Background(), tid, req, "المالك"); err != nil {
		t.Fatal(err)
	}
	req.CustomerPhone = "01512345679"
	_, err := s.Create(context.Background(), tid, req, "المالك")
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields["reference"] == "" {
		t.Fatalf("want the used-reference refusal, got %v", err)
	}
}

// Deleting a shipped order closes what it opened, like cancel: the pending collection line goes,
// the customer's open-order count closes and the held pieces go back.
func TestDeleteClosesWhatTheOrderOpened(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 5)
	o := newCodOrder(t, s, tid, "حقيبة", 1)
	run(t, s, tid, o.ID, "confirm", ActionInput{})
	run(t, s, tid, o.ID, "process", ActionInput{})
	run(t, s, tid, o.ID, "ship", ActionInput{Carrier: "bosta", CarrierLabel: "بوسطة"})
	ctx := context.Background()
	if err := s.Delete(ctx, tid, o.ID); err != nil {
		t.Fatal(err)
	}
	var lines, open int
	_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM collections WHERE order_id::text = $1`, o.ID).Scan(&lines); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `SELECT open_orders FROM customers WHERE tenant_id = $1
			AND regexp_replace(phone, '[^0-9]', '', 'g') = $2`, tid, "01012345678").Scan(&open)
	})
	if lines != 0 || open != 0 {
		t.Fatalf("delete left work open: collections %d open orders %d", lines, open)
	}
	if stockOf(t, s, tid, "حقيبة") != 5 {
		t.Fatalf("held pieces must go back: %d", stockOf(t, s, tid, "حقيبة"))
	}
}

// Pieces that left with a delivered or a lost order are gone: deleting the order, or reopening it and
// cancelling it, never puts them in stock.
func TestEndedOrderGivesNoStockBack(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 5)
	shipped := func() OrderView {
		o := newCodOrder(t, s, tid, "حقيبة", 1)
		for _, step := range []string{"confirm", "process"} {
			run(t, s, tid, o.ID, step, ActionInput{})
		}
		return run(t, s, tid, o.ID, "ship", ActionInput{Carrier: "own"})
	}
	delivered := run(t, s, tid, shipped().ID, "deliver", ActionInput{})
	lost := run(t, s, tid, shipped().ID, "lost", ActionInput{Kind: "lost", Bearer: "store"})
	again := run(t, s, tid, shipped().ID, "lost", ActionInput{Kind: "lost", Bearer: "store"})
	if delivered.StockHeld || lost.StockHeld || stockOf(t, s, tid, "حقيبة") != 2 {
		t.Fatalf("held after the end: %v %v stock %d", delivered.StockHeld, lost.StockHeld, stockOf(t, s, tid, "حقيبة"))
	}
	for _, id := range []string{delivered.ID, lost.ID} {
		if err := s.Delete(context.Background(), tid, id); err != nil {
			t.Fatal(err)
		}
	}
	run(t, s, tid, again.ID, "reopen", ActionInput{Reason: "رجع العميل"})
	run(t, s, tid, again.ID, "cancel", ActionInput{Reason: "سبب"})
	if n := stockOf(t, s, tid, "حقيبة"); n != 2 {
		t.Fatalf("pieces that left came back: stock %d, want 2", n)
	}
}

// moneyOf turns piasters written in tests into the money type.
func moneyOf(p int64) money.Piasters { return money.Piasters(p) }

// The server, not the screen, refuses a carrier share at or above the loss and a negative shipping cost.
func TestLostRefusesImpossibleAmounts(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "حقيبة", 5)
	o := newCodOrder(t, s, tid, "حقيبة", 1)
	run(t, s, tid, o.ID, "confirm", ActionInput{})
	run(t, s, tid, o.ID, "process", ActionInput{})
	run(t, s, tid, o.ID, "ship", ActionInput{Carrier: "bosta", CarrierLabel: "بوسطة"})
	ctx := context.Background()
	// The lost-shipment window starts from what the trip cost the store, never from the customer's price.
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE orders SET shipping_cost_piasters = 4500 WHERE tenant_id = $1 AND id = $2::uuid`, tid, o.ID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if v, err := s.Get(ctx, tid, o.ID); err != nil || v.ShippingCost == nil || *v.ShippingCost != 4500 || v.ShippingFee != 5000 {
		t.Fatalf("shipping cost of the order: %v %v", v.ShippingCost, err)
	}
	huge := 1e9
	var se *StepError
	if _, err := s.RunAction(ctx, tid, o.ID, "lost", ActionInput{Kind: "lost", Bearer: "split", CarrierAmount: &huge, ShippingCost: 50}, owner); !errors.As(err, &se) {
		t.Fatalf("carrier share above the loss: want a refusal, got %v", err)
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "lost", ActionInput{Kind: "lost", Bearer: "store", ShippingCost: -10}, owner); !errors.As(err, &se) {
		t.Fatalf("negative shipping cost: want a refusal, got %v", err)
	}
	small := 10.0
	run(t, s, tid, o.ID, "lost", ActionInput{Kind: "lost", Bearer: "split", CarrierAmount: &small, ShippingCost: 50})
}

// A member cannot write an automatic confirmation or cancellation into an order's history by
// sending the system's channel or by value.
func TestMemberCannotForgeAutomaticConfirmOrCancel(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "قميص", 10)
	ctx := context.Background()
	member := Actor{Name: "موظف", Member: true}
	o := newCodOrder(t, s, tid, "قميص", 1)
	got, err := s.RunAction(ctx, tid, o.ID, "confirm", ActionInput{Channel: "whatsapp"}, member)
	if err != nil {
		t.Fatal(err)
	}
	if got.ConfirmedBy != "manual" {
		t.Fatalf("a member forged an automatic confirmation: %q", got.ConfirmedBy)
	}
	o2 := newCodOrder(t, s, tid, "قميص", 1)
	got, err = s.RunAction(ctx, tid, o2.ID, "cancel", ActionInput{By: "auto", Reason: "سبب"}, member)
	if err != nil {
		t.Fatal(err)
	}
	if got.CancelledBy != "manual" {
		t.Fatalf("a member forged an automatic cancellation: %q", got.CancelledBy)
	}
}

// Compensation is capped at the carrier's agreed share and the same receipt is never recorded
// twice; a negative refund fee is refused.
func TestCompensationCapAndDuplicateReference(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "قميص", 10)
	ctx := context.Background()
	member := Actor{Name: "المالك", Member: true}
	o := newCodOrder(t, s, tid, "قميص", 1)
	for _, step := range []string{"confirm", "process"} {
		if _, err := s.RunAction(ctx, tid, o.ID, step, ActionInput{}, member); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "ship", ActionInput{Carrier: "own"}, member); err != nil {
		t.Fatal(err)
	}
	share := 100.0
	if _, err := s.RunAction(ctx, tid, o.ID, "lost", ActionInput{Kind: "lost", Bearer: "split", CarrierAmount: &share}, member); err != nil {
		t.Fatal(err)
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "compensation", ActionInput{Amount: 60, Reference: "C-1"}, member); err != nil {
		t.Fatal(err)
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "compensation", ActionInput{Amount: 60, Reference: "C-2"}, member); err == nil {
		t.Fatal("compensation above the carrier share must be refused")
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "compensation", ActionInput{Amount: 10, Reference: "C-1"}, member); err == nil {
		t.Fatal("the same compensation receipt twice must be refused")
	}
}

// A paid lost shipment needs its decision at once, and a refunded one is never also resent.
func TestLostPaidNeedsResolutionAndNoResendAfterRefund(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	member := Actor{Name: "المالك", Member: true}
	o := newWalletOrder(t, s, tid, 21000)
	if _, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 21000, Reference: "L-1", SenderPhone: "01098765432"}); err != nil {
		t.Fatal(err)
	}
	for _, step := range []string{"process"} {
		if _, err := s.RunAction(ctx, tid, o.ID, step, ActionInput{}, member); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "ship", ActionInput{Carrier: "own"}, member); err != nil {
		t.Fatal(err)
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "lost", ActionInput{Kind: "lost", Bearer: "carrier"}, member); err == nil {
		t.Fatal("a paid lost shipment without a resolution must be refused")
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "lost", ActionInput{Kind: "lost", Bearer: "carrier", Resolution: "refund"}, member); err != nil {
		t.Fatal(err)
	}
	if _, err := s.ResendLost(ctx, tid, o.ID, member); err == nil {
		t.Fatal("a shipment chosen for refund must not also be resent")
	}
}

// The customer's open orders follow the order: lost closes it, the resend opens its own, and
// reopening a closed order opens it again.
func TestOpenOrdersFollowLostResendAndReopen(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "قميص", 10)
	ctx := context.Background()
	member := Actor{Name: "المالك", Member: true}
	open := func() int {
		var n int
		if err := pool.QueryRow(ctx, `SELECT open_orders FROM customers WHERE tenant_id=$1 AND phone='01012345678'`, tid).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	o := newCodOrder(t, s, tid, "قميص", 1)
	if open() != 1 {
		t.Fatalf("open after create: %d", open())
	}
	for _, step := range []string{"confirm", "process"} {
		if _, err := s.RunAction(ctx, tid, o.ID, step, ActionInput{}, member); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "ship", ActionInput{Carrier: "own"}, member); err != nil {
		t.Fatal(err)
	}
	if _, err := s.RunAction(ctx, tid, o.ID, "lost", ActionInput{Kind: "lost", Bearer: "carrier", Resolution: "resend"}, member); err != nil {
		t.Fatal(err)
	}
	if open() != 0 {
		t.Fatalf("open after lost: %d", open())
	}
	if _, err := s.ResendLost(ctx, tid, o.ID, member); err != nil {
		t.Fatal(err)
	}
	if open() != 1 {
		t.Fatalf("open after resend: %d", open())
	}
	o2 := newCodOrder(t, s, tid, "قميص", 1)
	if _, err := s.RunAction(ctx, tid, o2.ID, "cancel", ActionInput{Reason: "سبب"}, member); err != nil {
		t.Fatal(err)
	}
	before := open()
	if _, err := s.RunAction(ctx, tid, o2.ID, "reopen", ActionInput{Reason: "رجع العميل"}, member); err != nil {
		t.Fatal(err)
	}
	if open() != before+1 {
		t.Fatalf("open after reopen: %d, want %d", open(), before+1)
	}
}

// A wallet order cancelled before paying and reopened waits for its transfer again: without the
// record it could never be paid, confirmed by hand, reminded or switched to cash.
func TestReopenCancelledUnpaidWalletWaitsForTransfer(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	o := newWalletOrder(t, s, tid, 21000)
	o = run(t, s, tid, o.ID, "cancel", ActionInput{Reason: "سبب"})
	if o.Transfer != nil {
		t.Fatalf("cancelled unpaid transfer: %+v", o.Transfer)
	}
	o = run(t, s, tid, o.ID, "reopen", ActionInput{Reason: "رجع العميل"})
	if o.Transfer == nil || o.Transfer.State != "awaiting" || o.Transfer.Amount != 21000 || o.PaymentStatus != "awaiting_transfer" {
		t.Fatalf("reopened order waits for its transfer: %+v status %s", o.Transfer, o.PaymentStatus)
	}
	if !hasAction(o.Actions, "confirm_transfer") || !hasAction(o.Actions, "switch_cod") {
		t.Fatalf("reopened order offers a way to pay: %+v", o.Actions)
	}
}

// A lost shipment resent keeps the original total: its shipping (and any discount) was already
// agreed, so the replacement collects the same amount, not the pieces' price alone.
func TestResendLostKeepsOriginalTotal(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	addProduct(t, s, tid, "قميص", 10)
	ctx := context.Background()
	o := newCodOrder(t, s, tid, "قميص", 1) // pieces 200, shipping 50, total 250
	for _, step := range []string{"confirm", "process"} {
		o = run(t, s, tid, o.ID, step, ActionInput{})
	}
	o = run(t, s, tid, o.ID, "ship", ActionInput{Carrier: "own"})
	o = run(t, s, tid, o.ID, "lost", ActionInput{Kind: "lost", Bearer: "carrier", Resolution: "resend"})
	v, err := s.ResendLost(ctx, tid, o.ID, owner)
	if err != nil {
		t.Fatal(err)
	}
	if v.Total != 25000 || v.MoneySummary.DueOnDelivery != 25000 || v.PaymentPlan != "cod" {
		t.Fatalf("resent order: total %v due %v plan %s", v.Total, v.MoneySummary.DueOnDelivery, v.PaymentPlan)
	}
}
