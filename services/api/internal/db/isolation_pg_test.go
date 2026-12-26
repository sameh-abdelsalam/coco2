package db_test

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// Row-level security must be forced on every tenant table, so even the role that owns the
// tables (the one the app connects with) cannot read another merchant's rows.
func TestEveryTenantTableForcesRowSecurity(t *testing.T) {
	pool := testdb.Open(t)
	rows, err := pool.Query(context.Background(), `SELECT relname FROM pg_class
		WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND relrowsecurity AND NOT relforcerowsecurity`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var name string
		_ = rows.Scan(&name)
		t.Errorf("table %s has row-level security but does not force it", name)
	}
}

// One merchant never sees another's orders, even with no tenant filter in the query.
// The test runs as a plain role (the CI database user is a superuser, which skips RLS).
func TestTenantsCannotSeeEachOther(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	a, b := uuid.New(), uuid.New()
	for _, tid := range []uuid.UUID{a, b} {
		if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "iso-"+tid.String()[:8]); err != nil {
			t.Fatal(err)
		}
	}
	insert := func(tid uuid.UUID, number string) {
		tx, err := pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = tx.Rollback(ctx) }()
		_, _ = tx.Exec(ctx, `SELECT set_config('app.current_tenant_id', $1, true)`, tid.String())
		if _, err := tx.Exec(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone)
			VALUES ($1, $2, '', 'عميل', '01000000000')`, tid, number); err != nil {
			t.Fatal(err)
		}
		if err := tx.Commit(ctx); err != nil {
			t.Fatal(err)
		}
	}
	insert(a, "#ISO-A")
	insert(b, "#ISO-B")

	if _, err := pool.Exec(ctx, `DO $$ BEGIN
		IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'coco_rls_probe') THEN CREATE ROLE coco_rls_probe NOSUPERUSER; END IF;
		END $$; GRANT SELECT ON orders TO coco_rls_probe`); err != nil {
		t.Fatal(err)
	}
	seen := func(tid uuid.UUID) []string {
		var out []string
		err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `SET LOCAL ROLE coco_rls_probe`); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `SELECT set_config('app.current_tenant_id', $1, true)`, tid.String()); err != nil {
				return err
			}
			rows, err := tx.Query(ctx, `SELECT order_number FROM orders WHERE order_number LIKE '#ISO-%'`)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var n string
				_ = rows.Scan(&n)
				out = append(out, n)
			}
			return rows.Err()
		})
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	if got := seen(a); len(got) != 1 || got[0] != "#ISO-A" {
		t.Errorf("tenant A sees %v, want only #ISO-A", got)
	}
	if got := seen(b); len(got) != 1 || got[0] != "#ISO-B" {
		t.Errorf("tenant B sees %v, want only #ISO-B", got)
	}
}

// A child row may not name another store's parent (0104): row security checks the child's
// own tenant, so the composite foreign key is what refuses a ledger line of store A on
// store B's order. The same line on A's own order is fine.
func TestChildCannotNameAnotherTenantsParent(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	a, b := uuid.New(), uuid.New()
	for _, tid := range []uuid.UUID{a, b} {
		if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`,
			tid, "fk-"+tid.String()[:8]); err != nil {
			t.Fatal(err)
		}
	}
	orderOf := func(tid uuid.UUID, number string) uuid.UUID {
		var id uuid.UUID
		err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `INSERT INTO orders (tenant_id, order_number, order_date,
				customer_name, customer_phone) VALUES ($1, $2, '', 'عميل', '01000000000') RETURNING id`,
				tid, number).Scan(&id)
		})
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	own, other := orderOf(a, "OR-A"), orderOf(b, "OR-B")
	ledger := func(orderID uuid.UUID) error {
		return db.WithTenantTx(ctx, pool, a, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `INSERT INTO order_money_ledger (tenant_id, order_id, kind, amount_piasters)
				VALUES ($1, $2, 'transfer', 10000)`, a, orderID)
			return err
		})
	}
	if err := ledger(other); err == nil {
		t.Fatal("ledger line of store A on store B's order was accepted")
	}
	if err := ledger(own); err != nil {
		t.Fatalf("ledger line on the store's own order: %v", err)
	}
}

// Every table with a tenant_id is either behind forced row security or is one of the
// platform tables below, which are read before a store is known (a code, a domain, a
// webhook route) or hold only ids and times for a worker. A new tenant table that forgets
// row security fails here instead of leaking one store's rows to another; adding a name
// below takes the same reason in its migration.
func TestTenantTablesForceRowSecurityOrArePlatform(t *testing.T) {
	pool := testdb.Open(t)
	platform := map[string]bool{
		"ad_link_codes": true, "ads_due": true, "ads_linked_tenants": true, "ai_tool_tokens": true, "chat_media_due": true,
		"message_links": true, "meta_channel_routes": true, "meta_outbox": true,
		"orders_sweep_due": true, "pay_codes": true, "phone_blocks": true,
		"phone_outcomes": true, "platform_actions": true, "platform_bans": true,
		"store_domains": true, "subscription_notices": true,
		"tenant_devices": true, "wa_click_tenants": true, "wa_outbox_due": true, "webhooks_due": true,
	}
	rows, err := pool.Query(context.Background(), `
		SELECT c.relname FROM pg_class c
		JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
		WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
		  AND NOT (c.relrowsecurity AND c.relforcerowsecurity)`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var name string
		_ = rows.Scan(&name)
		if !platform[name] {
			t.Errorf("tenant table %s has no forced row security and is not a platform table", name)
		}
		delete(platform, name)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	for name := range platform {
		t.Errorf("platform table %s is gone or gained row security; update the list", name)
	}
}
