package catalog

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// A line naming a variant that no longer exists must not take another variant's stock, and
// two lines of the same variant are checked together against the stock.
func TestStockNeverFallsBackToAnotherVariant(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "sx-"+suffix, "المالك", "", "sx-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	s := NewPGStore(pool)
	yes := true
	p, err := s.CreateProduct(WithActor(ctx, "المالك"), tid, Product{Name: "قميص " + suffix, Code: "SH-" + suffix,
		Category: Uncategorized, Status: "published", HasVariants: &yes,
		Variants: []ProductVariant{
			{Name: "أحمر", SKU: "SH-R-" + suffix, Price: 10000, Stock: 5},
			{Name: "أزرق", SKU: "SH-B-" + suffix, Price: 10000, Stock: 5},
		}})
	if err != nil {
		t.Fatal(err)
	}
	stockOf := func(name string) int {
		got, err := s.GetProduct(ctx, tid, p.ID)
		if err != nil {
			t.Fatal(err)
		}
		for _, v := range got.Variants {
			if v.Name == name {
				return v.Stock
			}
		}
		t.Fatalf("variant %q gone", name)
		return -1
	}
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		// "أخضر" was deleted or renamed: holding it changes nothing.
		if err := HoldInTx(ctx, tx, tid, []StockItem{{Name: p.Name, Variant: "أخضر", Quantity: 2}}); err != nil {
			return err
		}
		// Two lines of 3 red against 5 in stock are short together.
		short, err := ShortagesInTx(ctx, tx, tid, []StockItem{
			{Name: p.Name, Variant: "أحمر", Quantity: 3},
			{Name: p.Name, Variant: "أحمر", Quantity: 3},
		})
		if err != nil {
			return err
		}
		if len(short) != 1 {
			t.Fatalf("shortages = %v, want one line for 6 against 5", short)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if stockOf("أحمر") != 5 || stockOf("أزرق") != 5 {
		t.Fatalf("stock moved for a missing variant: red %d blue %d", stockOf("أحمر"), stockOf("أزرق"))
	}
}
