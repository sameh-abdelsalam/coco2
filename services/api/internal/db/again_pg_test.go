package db_test

import (
	"context"
	"fmt"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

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
