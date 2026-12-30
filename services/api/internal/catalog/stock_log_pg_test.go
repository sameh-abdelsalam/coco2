package catalog

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// Every stock change is logged with its reason, and the bell warns once when the stock reaches
// the limit (3 by default) and once when it runs out.
func TestStockLogAndLowStock(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "st-"+suffix, "المالك", "", "st-"+suffix+"@example.com", "hash")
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
	// An order took a piece while the edit page was open: a save that did not touch the quantity keeps
	// what is left, also when the variant was renamed (its id stays, so its orders still find it).
	id := p.Variants[0].ID
	move(false, 4, "OR-4") // 1 -> 5
	edit.Variants = []ProductVariant{{ID: id, Name: "أسود", Price: 50000, Stock: 9, KeepStock: true}}
	saved, err := s.UpdateProduct(WithActor(ctx, "المالك"), tid, p.ID, edit)
	if err != nil || saved.Variants[0].Stock != 5 || saved.Variants[0].KeepStock || saved.Variants[0].ID != id || saved.Variants[0].Name != "أسود" {
		t.Fatalf("an untouched quantity was written over the stock: %+v %v", saved.Variants, err)
	}
	if again, _ := s.Movements(ctx, tid, p.ID, 50); len(again) != 6 {
		t.Fatalf("an untouched quantity logged a movement: %+v", again[0])
	}
	// A quantity the merchant typed is what is saved.
	edit.Variants = []ProductVariant{{ID: id, Name: "أسود", Price: 50000, Stock: 9}}
	if saved, err = s.UpdateProduct(WithActor(ctx, "المالك"), tid, p.ID, edit); err != nil || saved.Variants[0].Stock != 9 {
		t.Fatalf("typed quantity: %+v %v", saved.Variants, err)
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

// A failed read must surface, not silently become the default limit of 3.
func TestLowStockAtPropagatesReadErrors(t *testing.T) {
	pool := testdb.Open(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "st-"+suffix, "المالك", "", "st-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	// The commit also fails on the cancelled context; the assertion is on LowStockAt itself.
	_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		cancel()
		if _, err := LowStockAt(ctx, tx, tid); err == nil {
			t.Error("a failed read must not become the default limit")
		}
		return nil
	})
}

// A stock move that commits while a product edit runs is not overwritten in the log as "no
// change": the edit's before-snapshot reads the variant rows locked, so it waits for the move
// and records the true change.
func TestEditSnapshotWaitsForAStockMove(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "st-"+suffix, "المالك", "", "st-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	s := NewPGStore(pool)
	f := false
	p, err := s.CreateProduct(WithActor(ctx, "المالك"), tid, Product{Name: "ساعة " + suffix, Code: "W-" + suffix, Category: Uncategorized, Status: "published",
		HasVariants: &f, Variants: []ProductVariant{{Name: "أساسي", Price: 50000, Stock: 10}}})
	if err != nil {
		t.Fatal(err)
	}
	variantID := p.Variants[0].ID

	// Hold the variant row, let the edit reach it, then move the stock to 8 and commit: the
	// edit (which sends the same absolute 10) must log +2 over 8, not "no change" over a stale 10.
	edited := make(chan error, 1)
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM product_variants WHERE tenant_id = $1 AND id = coco_uuid($2) FOR UPDATE`, tid, variantID); err != nil {
			return err
		}
		edit := p
		go func() {
			_, err := s.UpdateProduct(WithActor(ctx, "المالك"), tid, p.ID, edit)
			edited <- err
		}()
		time.Sleep(150 * time.Millisecond)
		_, err := tx.Exec(ctx, `UPDATE product_variants SET stock = 8 WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, variantID)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := <-edited; err != nil {
		t.Fatal(err)
	}
	list, err := s.Movements(ctx, tid, p.ID, 50)
	if err != nil {
		t.Fatal(err)
	}
	editChange := 0
	for _, m := range list {
		if m.Reason == ReasonEdit {
			editChange = m.Change
		}
	}
	if editChange != 2 {
		t.Fatalf("the edit must log +2 over the moved stock (8 -> 10), got change %d", editChange)
	}
	got, err := s.GetProduct(ctx, tid, p.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Variants[0].Stock != 10 {
		t.Fatalf("the saved stock is the merchant's value, got %d", got.Variants[0].Stock)
	}
}
