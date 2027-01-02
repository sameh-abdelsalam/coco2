package db_test

import (
	"context"
	"fmt"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// A change the database ended because two changes waited for each other runs again; any other error does not.
func TestWithTenantTxAgain(t *testing.T) {
	pool := testdb.Open(t)
	for code, want := range map[string]int{"40P01": 2, "23505": 1} {
		runs := 0
		err := db.WithTenantTxAgain(context.Background(), pool, uuid.New(), func(pgx.Tx) error {
			if runs++; runs == 1 {
				return fmt.Errorf("save: %w", &pgconn.PgError{Code: code})
			}
			return nil
		})
		if runs != want || (err == nil) != (code == "40P01") {
			t.Errorf("%s: ran %d times, error %v", code, runs, err)
		}
	}
}

// A report plans each query for its own store, and the connection goes back to the others unchanged.
func TestWithTenantReportPlansForItsStore(t *testing.T) {
	pool := testdb.Open(t)
	mode := func(run func(context.Context, *pgxpool.Pool, uuid.UUID, func(pgx.Tx) error) error) (got string) {
		if err := run(context.Background(), pool, uuid.New(), func(tx pgx.Tx) error {
			return tx.QueryRow(context.Background(), `SHOW plan_cache_mode`).Scan(&got)
		}); err != nil {
			t.Fatal(err)
		}
		return got
	}
	if report, after := mode(db.WithTenantReport), mode(db.WithTenantTx); report != "force_custom_plan" || after != "auto" {
		t.Errorf("report %q, after it %q", report, after)
	}
}
