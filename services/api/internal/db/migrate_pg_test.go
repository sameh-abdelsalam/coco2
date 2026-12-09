package db_test

import (
	"context"
	"testing"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
	"coco/services/api/migrations"
)

// Every migration must apply on a real PostgreSQL, roll back cleanly and apply again.
func TestMigrationsUpDownUp(t *testing.T) {
	ctx := context.Background()
	pool := testdb.Open(t) // applies every migration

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
