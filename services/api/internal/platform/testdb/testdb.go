// Package testdb gives tests a real PostgreSQL database with every migration applied.
// Tests that need it are skipped when TEST_DATABASE_URL is not set (the owner's machine has no
// local PostgreSQL); GitHub Actions sets it on every pull request.
package testdb

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/migrations"
)

// URL returns the test database address, or skips the test when there is none.
func URL(t *testing.T) string {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is not set: skipping a test that needs PostgreSQL")
	}
	return url
}

// Open connects to the test database, applies every migration and closes the pool when the
// test ends.
func Open(t *testing.T) *pgxpool.Pool {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := db.OpenPool(ctx, URL(t))
	if err != nil {
		t.Fatalf("connect to test database: %v", err)
	}
	t.Cleanup(pool.Close)
	if err := db.MigrateUp(ctx, pool, migrations.FS); err != nil {
		t.Fatalf("apply migrations: %v", err)
	}
	return pool
}
