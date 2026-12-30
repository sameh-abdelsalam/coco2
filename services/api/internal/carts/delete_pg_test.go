package carts

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/catalog"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
	"coco/services/api/internal/settings"
	"coco/services/api/internal/storefront"
)

// A cart the merchant deleted stays deleted when the store's carts are read again, until the
// customer comes back to it.
func TestDeletedCartStaysDeleted(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "dc-"+suffix, "المالك", "", "dc-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	cat := catalog.NewPGStore(pool)
	p, err := cat.CreateProduct(ctx, tid, catalog.Product{Name: "قميص " + suffix, Code: "SH-" + suffix, Category: catalog.Uncategorized,
		Status: "published", Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 25000, Stock: 5}}})
	if err != nil {
		t.Fatal(err)
	}
	svc := storefront.NewService(pool, cat, settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool))
	items, phone := []storefront.CartItem{{ProductID: p.ID, Quantity: 1}}, "01012345678"
	if _, err := svc.CreateCart(ctx, tid, storefront.CartPatch{Items: &items, Phone: &phone}); err != nil {
		t.Fatal(err)
	}
	store := NewStore(pool)
	// sweep sets the store cart's times, reads the carts again and lists what is abandoned.
	sweep := func(set string) []Cart {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `UPDATE storefront_carts SET `+set+` WHERE tenant_id = $1`, tid)
			return err
		}); err != nil {
			t.Fatal(err)
		}
		if err := svc.SweepCarts(ctx); err != nil {
			t.Fatal(err)
		}
		page, err := store.List(ctx, tid, ParseListParams(nil))
		if err != nil {
			t.Fatal(err)
		}
		return page.Carts
	}
	list := sweep(`updated_at = NOW() - INTERVAL '2 days'`)
	if len(list) != 1 {
		t.Fatalf("abandoned carts: %+v", list)
	}
	if err := store.Delete(ctx, tid, []string{list[0].ID}); err != nil {
		t.Fatal(err)
	}
	if list = sweep(`updated_at = updated_at`); len(list) != 0 {
		t.Fatalf("a deleted cart came back: %+v", list)
	}
	if list = sweep(`dropped_at = NOW() - INTERVAL '1 day', updated_at = NOW() - INTERVAL '3 hours'`); len(list) != 1 {
		t.Fatalf("the customer came back to the cart: %+v", list)
	}
}
