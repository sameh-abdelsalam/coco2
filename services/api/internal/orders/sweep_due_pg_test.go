package orders

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

// The sweep's list (orders_sweep_due): an order with timed work lists its store, the sweep takes the
// store off once nothing is due, and the full pass lists again a store whose mark was lost.
func TestSweepDueList(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	ctx := context.Background()
	listed := func() (ok bool) {
		_ = pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM orders_sweep_due WHERE tenant_id = $1)`, tid).Scan(&ok)
		return ok
	}
	o := newWalletOrder(t, s, tid, 50000) // waits for a transfer: due
	if !listed() {
		t.Fatal("a due order lists its store")
	}
	if err := s.Sweep(ctx); err != nil || !listed() {
		t.Fatalf("still due after a sweep: listed %v %v", listed(), err)
	}
	var saved []byte // the transfer, put back below
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT transfer FROM orders WHERE id = $1::uuid`, o.ID).Scan(&saved); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE orders SET transfer = NULL WHERE id = $1::uuid`, o.ID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if err := s.Sweep(ctx); err != nil || listed() {
		t.Fatalf("nothing due: listed %v %v", listed(), err)
	}
	// A lost mark: the order is due again but the store is not listed; the sweep's slice finds it.
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE orders SET transfer = $2 WHERE id = $1::uuid`, o.ID, saved)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `DELETE FROM orders_sweep_due WHERE tenant_id = $1`, tid); err != nil {
		t.Fatal(err)
	}
	// The slice's cursor just before this store, so the next sweep's slice opens it.
	if err := pool.QueryRow(ctx, `SELECT COALESCE((SELECT id FROM tenants WHERE id < $1 ORDER BY id DESC LIMIT 1), '00000000-0000-0000-0000-000000000000')`, tid).Scan(&s.sweepCursor); err != nil {
		t.Fatal(err)
	}
	if err := s.Sweep(ctx); err != nil || !listed() {
		t.Fatalf("full pass: listed %v %v", listed(), err)
	}
}
