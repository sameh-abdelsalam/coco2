package storefront

import (
	"context"
	"net/url"
	"testing"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
)

// A repeated checkout is held: the store page leaves the ads purchase to the server only when the
// server can report it, and its cart is not a recovered sale until the order is released.
func TestRepeatedCheckoutIsHeld(t *testing.T) {
	f := newRecoveryStore(t)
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
	place := func(tracking string) (string, OrderResult) {
		t.Helper()
		f.exec(`INSERT INTO store_settings (tenant_id, tracking) VALUES ($1, $2::jsonb) ON CONFLICT (tenant_id) DO UPDATE SET tracking = EXCLUDED.tracking`, tracking)
		items, gov := []CartItem{{ProductID: f.prod.ID, Quantity: 1}}, "القاهرة"
		cart, err := f.svc.CreateCart(ctx, f.tid, CartPatch{Items: &items, Governorate: &gov, Name: strp("سارة علي"), Phone: strp("01012345699")})
		if err != nil {
			t.Fatal(err)
		}
		f.exec(`UPDATE storefront_carts SET updated_at = $2 WHERE tenant_id = $1 AND id = $3`, time.Now().Add(-2*time.Hour), cart.ID)
		f.sweep(time.Now()) // the cart is listed as abandoned before its customer comes back
		res, err := f.svc.Checkout(ctx, f.tid, uuid.MustParse(cart.ID), CheckoutInput{Name: "سارة علي", Phone: "01012345699", Address: "شارع النيل، المعادي"})
		if err != nil {
			t.Fatal(err)
		}
		return cart.ID, res
	}
	const server = `{"meta":{"enabled":true,"id":"111","serverEvents":true,"token":"T"},"serverSide":true,"purchaseAt":"ordered"}`
	const browser = `{"meta":{"enabled":true,"id":"111"},"purchaseAt":"ordered"}`
	if _, first := place(server); first.PurchaseLater {
		t.Fatal("the first order must report its purchase at once")
	}
	held, res := place(server)
	if !res.PurchaseLater {
		t.Fatal("a held order's purchase must wait for the server")
	}
	if _, res := place(browser); res.PurchaseLater {
		t.Fatal("a browser-only pixel would never report this purchase")
	}

	status := func(st string) int {
		return f.count(`SELECT COUNT(*) FROM abandoned_carts WHERE tenant_id = $1 AND cart_id = $2 AND status LIKE $3`, held, st)
	}
	f.sweep(time.Now())
	if status("abandoned") != 1 {
		t.Fatal("a held order's cart was counted as recovered")
	}
	store := orders.NewStore(f.pool)
	list, err := store.List(ctx, f.tid, orders.ParseListParams(url.Values{"review": {"waiting"}, "number": {res.OrderNumber}}, time.Now(), time.UTC))
	if err != nil || len(list.Orders) != 1 {
		t.Fatalf("held order: %d %v", len(list.Orders), err)
	}
	if _, err := store.RunAction(ctx, f.tid, list.Orders[0].ID, "mark_fake", orders.ActionInput{}, orders.Actor{Name: "المالك"}); err != nil {
		t.Fatal(err)
	}
	f.sweep(time.Now())
	if status("%") != 0 {
		t.Fatal("a fake order left its cart on the abandoned carts page")
	}
}
