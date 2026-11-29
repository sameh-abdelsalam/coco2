package catalog

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

// Every stock change is logged with its reason, and the bell warns once when the stock reaches
// the limit (3 by default) and once when it runs out.
func TestStockLogAndLowStock(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "st-"+suffix, "المالك", "st-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	s := NewPGStore(pool)
	f := false
	p, err := s.CreateProduct(WithActor(ctx, "المالك"), tid, Product{Name: "ساعة " + suffix, Code: "W-" + suffix, Category: Uncategorized, Status: "published",
		HasVariants: &f, Variants: []ProductVariant{{Name: "أساسي", Price: 50000, Stock: 5}}})
	if err != nil {
		t.Fatal(err)
	}
	move := func(hold bool, n int, ref string) {
		err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			items := []StockItem{{Name: p.Name, Quantity: n}}
			if hold {
				return HoldInTx(ctx, tx, tid, items, StockRef{Reference: ref})
			}
			return ReleaseInTx(ctx, tx, tid, items, StockRef{Reference: ref})
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	move(true, 2, "OR-1") // 5 -> 3: low stock
	move(true, 1, "OR-2") // 3 -> 2: no second warning
	move(true, 9, "OR-3") // 2 -> 0: finished (never below zero)
	move(false, 1, "OR-3")

	list, err := s.Movements(ctx, tid, p.ID, 50)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 5 || list[0].Reason != ReasonRelease || list[0].StockAfter != 1 || list[1].Change != -2 || list[1].StockAfter != 0 || list[4].Reason != ReasonInitial || list[4].Change != 5 {
		t.Fatalf("movements: %+v", list)
	}
	// Saving the product without touching the stock (only the draft status) logs nothing, even when
	// its one variant comes with a made-up id (third live review, H-7).
	edit := p
	edit.Status = "draft"
	edit.Variants = []ProductVariant{{ID: "v1", Name: "أساسي", Price: 50000, Stock: 1}}
	if _, err := s.UpdateProduct(WithActor(ctx, "المالك"), tid, p.ID, edit); err != nil {
		t.Fatal(err)
	}
	if again, _ := s.Movements(ctx, tid, p.ID, 50); len(again) != 5 {
		t.Fatalf("a save without a stock change logged a movement: %+v", again[0])
	}
	var low, out int
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT COUNT(*) FILTER (WHERE kind = 'low_stock'), COUNT(*) FILTER (WHERE kind = 'out_of_stock') FROM notifications WHERE tenant_id = $1`, tid).Scan(&low, &out)
	}); err != nil {
		t.Fatal(err)
	}
	if low != 1 || out != 1 {
		t.Fatalf("notifications: low %d out %d", low, out)
	}
}
