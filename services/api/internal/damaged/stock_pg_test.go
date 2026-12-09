package damaged

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// The record keeps the stock in step with what it says for all of its life: a warehouse piece is
// out while the record says damaged and back when it says repaired, re-filing or deleting the
// record releases what it held, and the record's own day never changes when the edit form sends no
// date (it has no date field).
func TestRecordKeepsStockAndDate(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "ds-"+suffix, "المالك", "", "ds-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	s := NewStore(pool)
	seed := func(name string) {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			var id string
			if err := tx.QueryRow(ctx, `INSERT INTO products (tenant_id, name, code) VALUES ($1, $2, $3) RETURNING id::text`,
				tid, name, "P-"+name+"-"+suffix).Scan(&id); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, `INSERT INTO product_variants (tenant_id, product_id, name, sku, stock) VALUES ($1, $2::uuid, 'أساسي', $3, 10)`,
				tid, id, "S-"+name+"-"+suffix)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	seed("قميص")
	seed("بنطلون")
	stock := func(name string) int {
		t.Helper()
		var n int
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT v.stock FROM product_variants v JOIN products p ON p.id = v.product_id
				WHERE p.tenant_id = $1 AND p.name = $2`, tid, name).Scan(&n)
		}); err != nil {
			t.Fatal(err)
		}
		return n
	}

	// The default day is the store's Cairo day: 01:30 in Cairo on 2026-12-02 is still 2026-12-01 in UTC.
	s.now = func() time.Time { return time.Date(2026, 12, 1, 23, 30, 0, 0, time.UTC) }
	saved, err := s.Create(ctx, tid, Item{ProductName: "قميص", Quantity: 2, UnitCost: 1000, Source: "warehouse", Status: "pending"})
	if err != nil {
		t.Fatal(err)
	}
	if saved.Date != "2026-12-02" {
		t.Fatalf("the Cairo day: %q", saved.Date)
	}
	if stock("قميص") != 8 {
		t.Fatalf("a warehouse piece leaves the stock: %d", stock("قميص"))
	}

	// An edit sends no date (the form has none): the record keeps its own day.
	edited, err := s.Update(ctx, tid, saved.ID, Item{ProductName: "قميص", Quantity: 5, UnitCost: 1000, Source: "warehouse", Status: "pending"})
	if err != nil {
		t.Fatal(err)
	}
	if edited.Date != "2026-12-02" || stock("قميص") != 5 {
		t.Fatalf("an edit keeps the day and holds the difference: %q %d", edited.Date, stock("قميص"))
	}

	// «أُصلح وعاد للمخزون», then damaged again: the pieces come back once and leave once more.
	if _, err := s.SetStatus(ctx, tid, saved.ID, "repaired"); err != nil {
		t.Fatal(err)
	}
	if stock("قميص") != 10 {
		t.Fatalf("a repaired piece is back: %d", stock("قميص"))
	}
	if _, err := s.SetStatus(ctx, tid, saved.ID, "pending"); err != nil {
		t.Fatal(err)
	}
	if stock("قميص") != 5 {
		t.Fatalf("damaged again: %d", stock("قميص"))
	}
	if _, err := s.SetStatus(ctx, tid, saved.ID, "written_off"); err != nil {
		t.Fatal(err)
	}
	if stock("قميص") != 5 {
		t.Fatalf("written off moves nothing: %d", stock("قميص"))
	}

	// Re-filing to another product releases the old hold and takes the new one.
	if _, err := s.Update(ctx, tid, saved.ID, Item{ProductName: "بنطلون", Quantity: 5, UnitCost: 1000, Source: "warehouse", Status: "pending"}); err != nil {
		t.Fatal(err)
	}
	if stock("قميص") != 10 || stock("بنطلون") != 5 {
		t.Fatalf("re-filed: %d %d", stock("قميص"), stock("بنطلون"))
	}

	// Return and shipping damage never held stock, and a record born repaired holds none either.
	if _, err := s.Create(ctx, tid, Item{ProductName: "قميص", Quantity: 3, UnitCost: 1000, Source: "shipping", Status: "pending"}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Create(ctx, tid, Item{ProductName: "قميص", Quantity: 2, UnitCost: 1000, Source: "warehouse", Status: "repaired"}); err != nil {
		t.Fatal(err)
	}
	if stock("قميص") != 10 {
		t.Fatalf("nothing else held: %d", stock("قميص"))
	}

	// Deleting the record releases what it held; a missing one is still not found.
	if err := s.Delete(ctx, tid, saved.ID); err != nil {
		t.Fatal(err)
	}
	if stock("بنطلون") != 10 {
		t.Fatalf("delete releases: %d", stock("بنطلون"))
	}
	if err := s.Delete(ctx, tid, uuid.NewString()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("missing record: %v", err)
	}
}
