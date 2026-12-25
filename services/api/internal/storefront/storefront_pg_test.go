package storefront

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/catalog"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
	"coco/services/api/internal/settings"
)

// A store order from an empty cart to an order in the dashboard: the server prices it from the
// catalog and the shipping method, a retried checkout returns the same order, the order is a
// store order, the customer tracks it only with their phone, and another store sees nothing.
func TestCartToOrder(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	reg := auth.NewPGStore(pool)
	u, err := reg.RegisterTenantAndOwner(ctx, "متجر "+suffix, "sf-"+suffix, "المالك", "", "sf-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	other, err := reg.RegisterTenantAndOwner(ctx, "آخر "+suffix, "sf2-"+suffix, "المالك", "", "sf2-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID

	apps := integrations.NewPGStore(pool)
	if _, err := apps.Install(ctx, tid, "cod", "payment", "الدفع عند الاستلام", integrations.IntegrationSettings{}); err != nil {
		t.Fatal(err)
	}
	if _, err := apps.Install(ctx, tid, "own", "shipping", "مناديب المتجر", integrations.IntegrationSettings{
		Rates: map[string]integrations.GovernorateRate{"القاهرة": {Ships: true, ShippingPrices: integrations.ShippingPrices{Price: p(6000)}}}}); err != nil {
		t.Fatal(err)
	}
	cat := catalog.NewPGStore(pool)
	prod, err := cat.CreateProduct(ctx, tid, catalog.Product{Name: "عربية دريفت " + suffix, Code: "RC-" + suffix, Category: catalog.Uncategorized,
		Status: "published", Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 50000, Stock: 5}}})
	if err != nil {
		t.Fatal(err)
	}
	svc := NewService(pool, cat, settings.NewStore(pool), apps, discounts.NewPGStore(pool), orders.NewStore(pool))

	cfg, err := svc.Config(ctx, tid)
	if err != nil || !cfg.Store.Active || len(cfg.Payments) != 1 || len(cfg.Shipping.Governorates) != 1 || cfg.Shipping.Governorates[0].Price != 6000 {
		t.Fatalf("config: %+v %v", cfg, err)
	}
	page, err := svc.Products(ctx, tid, ProductQuery{})
	if err != nil || page.Total != 1 || page.Data[0].PriceFrom != 50000 {
		t.Fatalf("products: %+v %v", page, err)
	}

	items := []CartItem{{ProductID: prod.ID, Quantity: 2}}
	gov := "القاهرة"
	cart, err := svc.CreateCart(ctx, tid, CartPatch{Items: &items, Governorate: &gov})
	if err != nil || cart.Totals.Total != 106000 || len(cart.Problems) != 0 {
		t.Fatalf("cart: %+v %v", cart, err)
	}
	cid := uuid.MustParse(cart.ID)
	if _, err := svc.GetCart(ctx, other.TenantID, cid); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another store read the cart: %v", err)
	}

	// Missing name and a wrong phone stop the order with field messages.
	_, err = svc.Checkout(ctx, tid, cid, CheckoutInput{Phone: "123", Address: "شارع النيل"})
	var ce *CheckoutError
	if !errors.As(err, &ce) || ce.Fields["phone"] == "" || ce.Fields["name"] == "" {
		t.Fatalf("bad checkout: %v", err)
	}

	// A blocked customer cannot order, even from their extra number (migration 0030); unblocking lets them order again.
	blockedCustomers := customers.NewPGStore(pool)
	bc, err := blockedCustomers.Create(ctx, tid, customers.Customer{Name: "أحمد علي", Phone: "01099990000", AltPhone: "01012345678", Governorate: gov, Blocked: true, BlockedReason: "رفض متكرر"})
	if err != nil {
		t.Fatal(err)
	}
	_, err = svc.Checkout(ctx, tid, cid, CheckoutInput{Name: "أحمد علي", Phone: "01012345678", Address: "شارع النيل"})
	if !errors.As(err, &ce) || ce.Fields["phone"] != customers.BlockedMessage {
		t.Fatalf("blocked number ordered: %v", err)
	}
	bc.Blocked = false
	if _, err := blockedCustomers.Update(ctx, tid, bc.ID, bc); err != nil {
		t.Fatal(err)
	}

	in := CheckoutInput{Name: "أحمد علي", Phone: "01012345678", Address: "شارع النيل، المعادي"}
	res, err := svc.Checkout(ctx, tid, cid, in)
	if err != nil || res.OrderNumber == "" || res.Total != 106000 || res.Next != "confirmation" {
		t.Fatalf("checkout: %+v %v", res, err)
	}
	again, err := svc.Checkout(ctx, tid, cid, in)
	if err != nil || again.OrderNumber != res.OrderNumber {
		t.Fatalf("retried checkout made another order: %+v %v", again, err)
	}
	if _, err := svc.UpdateCart(ctx, tid, cid, CartPatch{Items: &items}); !errors.Is(err, ErrCartOrdered) {
		t.Fatalf("an ordered cart changed: %v", err)
	}

	tracked, err := svc.TrackOrder(ctx, tid, res.OrderNumber, "01012345678")
	if err != nil || tracked.Total != 106000 || len(tracked.Items) != 1 || tracked.StatusLabel == "" || tracked.PayOnDelivery != 106000 {
		t.Fatalf("track: %+v %v", tracked, err)
	}
	if _, err := svc.TrackOrder(ctx, tid, res.OrderNumber, "01199999999"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("tracked with another phone: %v", err)
	}
	if _, err := svc.TrackOrder(ctx, other.TenantID, res.OrderNumber, "01012345678"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another store tracked the order: %v", err)
	}
	// By the number alone the phone is masked; with the right phone it shows in full; a phone alone lists nothing (F-P2, 2026-12-08).
	if byNumber, err := svc.TrackOrder(ctx, tid, res.OrderNumber, ""); err != nil || byNumber.Phone != "010*****678" {
		t.Fatalf("track by number: %q %v", byNumber.Phone, err)
	}
	// The order line carries the exact variant the customer picked, so stock never has to
	// be matched back by name.
	var lineVariant string
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT COALESCE(variant_id::text, '') FROM order_items oi
			JOIN orders o ON o.id = oi.order_id WHERE o.tenant_id = $1 AND o.order_number = $2`, tid, res.OrderNumber).Scan(&lineVariant)
	})
	if err != nil || lineVariant != prod.Variants[0].ID {
		t.Fatalf("order line variant = %q, want %q (%v)", lineVariant, prod.Variants[0].ID, err)
	}
	var channel, carrier string
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT channel, carrier FROM orders WHERE tenant_id = $1 AND order_number = $2`, tid, res.OrderNumber).Scan(&channel, &carrier)
	})
	if err != nil || channel != "store" || carrier != "own" {
		t.Fatalf("saved order: channel %q carrier %q %v", channel, carrier, err)
	}
}

// A rejected create leaves no cart row: the insert and the patch are one transaction, so an
// invalid patch (too many lines, a quantity out of range) rolls the new cart back.
func TestCreateCartRejectedLeavesNoRow(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "sf3-"+suffix, "المالك", "", "sf3-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	svc := NewService(pool, catalog.NewPGStore(pool), settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool))
	count := func() int {
		var n int
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT COUNT(*) FROM storefront_carts WHERE tenant_id = $1`, tid).Scan(&n)
		}); err != nil {
			t.Fatal(err)
		}
		return n
	}
	tooMany := make([]CartItem, maxCartLines+1)
	for i := range tooMany {
		tooMany[i] = CartItem{ProductID: "p", Quantity: 1}
	}
	if _, err := svc.CreateCart(ctx, tid, CartPatch{Items: &tooMany}); !errors.Is(err, ErrInvalidCart) {
		t.Fatalf("too many lines: %v", err)
	}
	overQty := []CartItem{{ProductID: "p", Quantity: maxLineQuantity + 1}}
	if _, err := svc.CreateCart(ctx, tid, CartPatch{Items: &overQty}); !errors.Is(err, ErrInvalidCart) {
		t.Fatalf("quantity out of range: %v", err)
	}
	if n := count(); n != 0 {
		t.Fatalf("rejected creates left %d cart row(s)", n)
	}
	cart, err := svc.CreateCart(ctx, tid, CartPatch{})
	if err != nil || cart.ID == "" {
		t.Fatalf("valid create: %+v %v", cart, err)
	}
	if n := count(); n != 1 {
		t.Fatalf("cart rows = %d, want 1", n)
	}
}
