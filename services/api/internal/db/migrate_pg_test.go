package db_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
	"coco/services/api/migrations"
)

// Every migration must apply on a real PostgreSQL, roll back cleanly and apply again.
func TestMigrationsUpDownUp(t *testing.T) {
	ctx := context.Background()
	pool := testdb.Open(t) // applies every migration

	// No check or reference guards new rows only: a NOT VALID one is validated by a later migration.
	var unchecked []string
	if err := pool.QueryRow(ctx, `SELECT COALESCE(array_agg(conrelid::regclass || '.' || conname), '{}')
		FROM pg_constraint WHERE NOT convalidated`).Scan(&unchecked); err != nil {
		t.Fatalf("read constraints: %v", err)
	}
	if len(unchecked) > 0 {
		t.Fatalf("constraints that skip old rows: %v", unchecked)
	}

	if err := db.MigrateDown(ctx, pool, migrations.FS); err != nil {
		t.Fatalf("roll back: %v", err)
	}
	var left int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM schema_migrations`).Scan(&left); err != nil {
		t.Fatalf("count migrations: %v", err)
	}
	if left != 0 {
		t.Fatalf("after rollback %d migrations are still recorded", left)
	}
	if err := db.MigrateUp(ctx, pool, migrations.FS); err != nil {
		t.Fatalf("apply again: %v", err)
	}
}

// 0139 must read the old rows although the owner is a plain role behind forced row security, as on
// the server: a good queued row whose parent is hidden passes, and an orphan of a hidden table is refused.
func TestValidateReadsHiddenRows(t *testing.T) {
	ctx := context.Background()
	pool := testdb.Open(t)
	migs, err := db.LoadMigrations(migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	var sql string
	for _, m := range migs {
		if strings.HasPrefix(m.Version, "0139_") {
			sql = m.UpSQL
		}
	}
	if sql == "" {
		t.Fatal("migration 0139 not found")
	}
	run := func(orphan string) (unchecked, unforced int, err error) {
		tx, e := pool.Begin(ctx)
		if e != nil {
			t.Fatal(e)
		}
		defer func() { _ = tx.Rollback(ctx) }()
		if _, e := tx.Exec(ctx, `DO $$ BEGIN
			IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'coco_rls_probe') THEN CREATE ROLE coco_rls_probe NOSUPERUSER; END IF;
			END $$;
			CREATE SCHEMA probe AUTHORIZATION coco_rls_probe;
			SET LOCAL ROLE coco_rls_probe;
			SET LOCAL search_path = probe;
			CREATE TABLE parent (tenant_id INT, id INT, PRIMARY KEY (tenant_id, id));
			CREATE TABLE child (tenant_id INT, parent_id INT);
			CREATE TABLE queue (tenant_id INT, parent_id INT);
			INSERT INTO parent VALUES (1, 1);
			INSERT INTO child VALUES (1, 1);
			INSERT INTO queue VALUES (1, 1);`+orphan+`
			ALTER TABLE child ADD CONSTRAINT child_parent FOREIGN KEY (tenant_id, parent_id) REFERENCES parent NOT VALID;
			ALTER TABLE queue ADD CONSTRAINT queue_parent FOREIGN KEY (tenant_id, parent_id) REFERENCES parent NOT VALID;
			ALTER TABLE parent ENABLE ROW LEVEL SECURITY;
			ALTER TABLE parent FORCE ROW LEVEL SECURITY;
			ALTER TABLE child ENABLE ROW LEVEL SECURITY;
			ALTER TABLE child FORCE ROW LEVEL SECURITY;`); e != nil {
			t.Fatal(e)
		}
		if _, err = tx.Exec(ctx, sql); err != nil {
			return 0, 0, err
		}
		if e := tx.QueryRow(ctx, `SELECT
			(SELECT COUNT(*) FROM pg_constraint WHERE connamespace = 'probe'::regnamespace AND NOT convalidated),
			(SELECT COUNT(*) FROM pg_class WHERE relnamespace = 'probe'::regnamespace AND relrowsecurity AND NOT relforcerowsecurity)`).
			Scan(&unchecked, &unforced); e != nil {
			t.Fatal(e)
		}
		return unchecked, unforced, nil
	}

	if unchecked, unforced, err := run(""); err != nil || unchecked != 0 || unforced != 0 {
		t.Fatalf("good rows: %v, %d not validated, %d tables left without forced row security", err, unchecked, unforced)
	}
	_, _, err = run(`INSERT INTO child VALUES (2, 1);`)
	var pg *pgconn.PgError
	if !errors.As(err, &pg) || pg.Code != "23503" {
		t.Fatalf("a row that points at another store's parent: %v, want a foreign key refusal", err)
	}
}

// 0103 repairs the 0045 and 0089 backfills, which ran under forced row security with no
// tenant set and so touched no row: a pre-0045 order line gets its variant, and a finished
// order and a blocked customer from before 0089 reach the platform rating tables. The rows
// the triggers write today are removed first, to stand in for that older data.
func TestBackfillRepairs(t *testing.T) {
	ctx := context.Background()
	pool := testdb.Open(t)
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`,
		tid, "bf-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	var variantID, orderID uuid.UUID
	err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		var productID uuid.UUID
		if err := tx.QueryRow(ctx, `INSERT INTO products (tenant_id, name, code)
			VALUES ($1, 'قميص', 'P1') RETURNING id`, tid).Scan(&productID); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `INSERT INTO product_variants (tenant_id, product_id, name, sku)
			VALUES ($1, $2, 'أحمر', 'S1') RETURNING id`, tid, productID).Scan(&variantID); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `INSERT INTO orders (tenant_id, order_number, order_date,
			customer_name, customer_phone, delivery_status)
			VALUES ($1, 'OR-1', '', 'عميل', '01000000000', 'delivery_refused') RETURNING id`,
			tid).Scan(&orderID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO order_items (tenant_id, order_id, name, variant,
			quantity, unit_price_piasters) VALUES ($1, $2, 'قميص', 'أحمر', 1, 10000)`, tid, orderID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO customers (tenant_id, name, phone, governorate, blocked)
			VALUES ($1, 'عميل', '01000000000', 'القاهرة', true)`, tid)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `DELETE FROM phone_outcomes WHERE order_id = $1`, orderID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `DELETE FROM phone_blocks WHERE tenant_id = $1`, tid); err != nil {
		t.Fatal(err)
	}

	migs, err := db.LoadMigrations(migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	ran := false
	for _, m := range migs {
		if strings.HasPrefix(m.Version, "0103_") {
			if _, err := pool.Exec(ctx, m.UpSQL); err != nil {
				t.Fatalf("0103 up: %v", err)
			}
			ran = true
		}
	}
	if !ran {
		t.Fatal("migration 0103 not found")
	}

	var gotVariant uuid.UUID
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT variant_id FROM order_items WHERE order_id = $1`, orderID).Scan(&gotVariant)
	})
	if err != nil || gotVariant != variantID {
		t.Fatalf("variant_id = %v, %v; want %v", gotVariant, err, variantID)
	}
	var outcome string
	if err := pool.QueryRow(ctx, `SELECT outcome FROM phone_outcomes WHERE order_id = $1`, orderID).Scan(&outcome); err != nil || outcome != "refused" {
		t.Fatalf("phone_outcomes = %q, %v; want refused", outcome, err)
	}
	var blocks int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM phone_blocks WHERE tenant_id = $1 AND phone = '01000000000'`, tid).Scan(&blocks); err != nil || blocks != 1 {
		t.Fatalf("phone_blocks = %d, %v; want 1", blocks, err)
	}
}

// Every tenant table can be reached by tenant_id alone (0105): deleting a store cascades
// from tenants, and a table with no tenant-leading index is read whole for it.
func TestTenantTablesHaveTenantIndex(t *testing.T) {
	pool := testdb.Open(t)
	rows, err := pool.Query(context.Background(), `
		SELECT c.relname FROM pg_class c
		JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
		WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
		  AND NOT EXISTS (
			SELECT 1 FROM pg_index i
			WHERE i.indrelid = c.oid AND (string_to_array(i.indkey::text, ' '))[1]::int = a.attnum)`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var name string
		_ = rows.Scan(&name)
		t.Errorf("table %s has tenant_id but no index starting with it", name)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
}

// The subscription money checks (0106): a negative plan price and a refund past what was
// paid are refused by the database, while a platform-granted plan (amount 0) still records.
func TestSubscriptionMoneyChecks(t *testing.T) {
	ctx := context.Background()
	pool := testdb.Open(t)
	if _, err := pool.Exec(ctx, `UPDATE platform_settings SET price_3m = -3900`); err == nil {
		t.Fatal("negative price_3m was accepted")
	}
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`,
		tid, "mc-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	insert := func(amount, refunded int64) error {
		return db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `INSERT INTO subscription_payments
				(tenant_id, amount_piasters, refunded_piasters, plan, months)
				VALUES ($1, $2, $3, '3m', 3)`, tid, amount, refunded)
			return err
		})
	}
	if err := insert(390000, 390001); err == nil {
		t.Fatal("refund past the amount paid was accepted")
	}
	if err := insert(-100, 0); err == nil {
		t.Fatal("negative amount was accepted")
	}
	if err := insert(0, 0); err != nil {
		t.Fatalf("platform-granted plan (amount 0): %v", err)
	}
}

// A migration that needs a table a long query holds steps back every few seconds, so other
// requests to the table get through while it waits, and applies once the query ends.
func TestMigrationNeverBlocksRequests(t *testing.T) {
	ctx := context.Background()
	pool := testdb.Open(t)
	fs := fstest.MapFS{
		"9001_lock_probe.up.sql":   {Data: []byte(`ALTER TABLE lock_probe ADD COLUMN b INT`)},
		"9001_lock_probe.down.sql": {Data: []byte(`ALTER TABLE lock_probe DROP COLUMN b`)},
	}
	if _, err := pool.Exec(ctx, `DROP TABLE IF EXISTS lock_probe; CREATE TABLE lock_probe (a INT)`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DROP TABLE IF EXISTS lock_probe`)
		_, _ = pool.Exec(ctx, `DELETE FROM schema_migrations WHERE version = '9001_lock_probe'`)
	})
	long, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = long.Rollback(ctx) }()
	if _, err := long.Exec(ctx, `SELECT * FROM lock_probe`); err != nil { // held until the transaction ends
		t.Fatal(err)
	}
	migrated := make(chan error, 1)
	go func() { migrated <- db.MigrateUp(ctx, pool, fs) }()
	time.Sleep(500 * time.Millisecond) // the migration is waiting now
	if _, err := pool.Exec(ctx, `SELECT * FROM lock_probe`); err != nil {
		t.Fatalf("a request behind the waiting migration never got through: %v", err)
	}
	select {
	case err := <-migrated:
		t.Fatalf("the migration ended while the table was held: %v", err)
	default:
	}
	_ = long.Rollback(ctx)
	if err := <-migrated; err != nil {
		t.Fatalf("the migration did not apply after the table was free: %v", err)
	}
}
