package db_test

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// Two open transactions list one store at once: neither waits for the other (two orders deadlocked
// here), the store is read once, and Done takes every row off.
func TestDueListNoWait(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	for _, table := range []string{"wa_outbox_due", "orders_sweep_due", "webhooks_due", "ads_due"} {
		tid := uuid.New()
		if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name, paid_until) VALUES ($1, $2, 'متجر', NOW() + INTERVAL '1 day')`, tid, "due-"+tid.String()[:8]); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _, _ = pool.Exec(ctx, `DELETE FROM tenants WHERE id = $1`, tid) })
		if _, err := pool.Exec(ctx, `DELETE FROM `+table+` WHERE tenant_id = $1`, tid); err != nil {
			t.Fatal(err)
		}
		one, two := hold(t, pool, table, tid), hold(t, pool, table, tid)
		if err := errors.Join(one.Commit(ctx), two.Commit(ctx)); err != nil {
			t.Fatal(err)
		}
		l := &db.DueList{Table: table, Has: "false"}
		times := func() (n int) {
			stores, err := l.Stores(ctx, pool, 0)
			if err != nil {
				t.Fatal(err)
			}
			for _, s := range stores {
				if s == tid {
					n++
				}
			}
			return n
		}
		if n := times(); n != 1 {
			t.Fatalf("%s: the store is read %d times", table, n)
		}
		if err := l.Done(ctx, pool, tid, l.Has); err != nil || times() != 0 {
			t.Fatalf("%s: still listed after Done (%v)", table, err)
		}
	}
}

// hold lists the store in a transaction it leaves open.
func hold(t *testing.T, pool *pgxpool.Pool, table string, tid uuid.UUID) pgx.Tx {
	t.Helper()
	ctx := context.Background()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(ctx) })
	if _, err := tx.Exec(ctx, `SET LOCAL lock_timeout = '2s'`); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO `+table+` (tenant_id) VALUES ($1) ON CONFLICT DO NOTHING`, tid); err != nil {
		t.Fatalf("%s: one order waited for the other: %v", table, err)
	}
	return tx
}
