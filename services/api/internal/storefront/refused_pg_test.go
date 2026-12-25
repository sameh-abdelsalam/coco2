package storefront

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
)

// sells turns on cash on delivery and shipping to Cairo.
func (f recoveryStore) sells(t *testing.T) {
	t.Helper()
	ctx := context.Background()
	apps := integrations.NewPGStore(f.pool)
	if _, err := apps.Install(ctx, f.tid, "cod", "payment", "الدفع عند الاستلام", integrations.IntegrationSettings{}); err != nil {
		t.Fatal(err)
	}
	price := money.Piasters(6000)
	if _, err := apps.Install(ctx, f.tid, "own", "shipping", "مناديب المتجر", integrations.IntegrationSettings{
		Rates: map[string]integrations.GovernorateRate{"القاهرة": {Ships: true, ShippingPrices: integrations.ShippingPrices{Price: &price}}}}); err != nil {
		t.Fatal(err)
	}
}

// A blocked customer is refused, and the merchant sees who tried, with what, once a day; the row
// goes once the customer orders. A checkout found suspect is held, never refused.
func TestRefusedCheckoutIsKept(t *testing.T) {
	f := newRecoveryStore(t)
	f.sells(t)
	ctx := context.Background()
	in := CheckoutInput{Name: "سارة علي", Phone: "01012345688", Address: "شارع النيل، المعادي"}
	checkout := func(in CheckoutInput) (OrderResult, error) {
		t.Helper()
		items, gov := []CartItem{{ProductID: f.prod.ID, Quantity: 1}}, "القاهرة"
		cart, err := f.svc.CreateCart(ctx, f.tid, CartPatch{Items: &items, Governorate: &gov})
		if err != nil {
			t.Fatal(err)
		}
		return f.svc.Checkout(ctx, f.tid, uuid.MustParse(cart.ID), in)
	}
	people := customers.NewPGStore(f.pool)
	c, err := people.Create(ctx, f.tid, customers.Customer{Name: in.Name, Phone: in.Phone, Governorate: "القاهرة", Blocked: true, BlockedReason: "اختبار"})
	if err != nil {
		t.Fatal(err)
	}
	for range 2 {
		var ce *CheckoutError
		if _, err := checkout(in); !errors.As(err, &ce) || ce.Fields["phone"] == "" {
			t.Fatalf("blocked: %v", err)
		}
	}
	store := orders.NewStore(f.pool)
	list, total, err := store.Refused(ctx, f.tid, "سارة", 1, 30)
	if err != nil || total != 1 || len(list) != 1 {
		t.Fatalf("refused: %d %v", total, err)
	}
	if r := list[0]; r.Tries != 2 || r.Reason != orders.RefusedBlocked || r.Value != 31000 || r.Products != f.prod.Name || r.CustomerID != c.ID {
		t.Fatalf("refused: %+v", r)
	}
	c.Blocked = false
	if _, err := people.Update(ctx, f.tid, c.ID, c); err != nil {
		t.Fatal(err)
	}
	in.Suspect = []string{"محاولات طلب كثيرة من جهاز واحد خلال ساعة"}
	res, err := checkout(in)
	if err != nil {
		t.Fatal(err)
	}
	if n := f.count(`SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND order_number = $2 AND status_view = 'under_review' AND review->>'kind' = 'suspect'`, res.OrderNumber); n != 1 {
		t.Fatal("a suspect checkout must be held")
	}
	if n := f.count(`SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND order_number = $2 AND review ? 'releaseAt'`, res.OrderNumber); n != 0 {
		t.Fatal("a script's order must wait for the merchant, never go on by itself")
	}
	// The same order again from the same script is a duplicate, and still waits for the merchant.
	if res, err = checkout(in); err != nil {
		t.Fatal(err)
	}
	if n := f.count(`SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND order_number = $2 AND review->>'kind' = 'duplicate' AND NOT review ? 'releaseAt'`, res.OrderNumber); n != 1 {
		t.Fatal("a script's repeated order must not go on by itself")
	}
	if _, total, err := store.Refused(ctx, f.tid, "", 1, 30); err != nil || total != 0 {
		t.Fatalf("after the order: %d %v", total, err)
	}
	// The review is off, so the order cannot be held: refused as past the limit.
	f.exec(`INSERT INTO store_settings (tenant_id, order_flow) VALUES ($1, '{"reviewOn": false}') ON CONFLICT (tenant_id) DO UPDATE SET order_flow = EXCLUDED.order_flow`)
	if _, err := checkout(in); !errors.Is(err, orders.ErrTooManyTries) {
		t.Fatalf("past the limit with the review off: %v", err)
	}
	f.exec(`UPDATE refused_checkouts SET last_at = NOW() - INTERVAL '31 days' WHERE tenant_id = $1`)
	if err := orders.CleanupRefused(ctx, f.pool); err != nil {
		t.Fatal(err)
	}
	if n := f.count(`SELECT COUNT(*) FROM refused_checkouts WHERE tenant_id = $1`); n != 0 {
		t.Fatal("kept past 30 days")
	}
}
