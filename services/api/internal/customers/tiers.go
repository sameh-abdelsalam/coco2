package customers

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
)

// RefreshTiersEvery is how often the worker refreshes the tiers kept on the customer rows.
const RefreshTiersEvery = 24 * time.Hour

// RefreshTiers refreshes the tier kept on every customer row (migration 0047), store by store.
// Triggers keep it current when an order, a customer or the rating settings change; this daily pass
// covers what only time changes: a refusal leaving the last 30 days, an order leaving the rating
// window. It returns how many customers changed tier.
func RefreshTiers(ctx context.Context, pool *pgxpool.Pool) (int, error) {
	rows, err := pool.Query(ctx, `SELECT id FROM tenants`)
	if err != nil {
		return 0, err
	}
	var tenants []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return 0, err
		}
		tenants = append(tenants, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}
	changed := 0
	var firstErr error
	for _, tid := range tenants {
		if ctx.Err() != nil {
			return changed, errors.Join(firstErr, ctx.Err())
		}
		var n int
		// Again: it locks many customers, and orders of the same customers come in meanwhile.
		err := db.WithTenantTxAgain(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT coco_refresh_store_tiers($1)`, tid).Scan(&n)
		})
		if err == nil {
			changed += n
		}
		if err != nil && firstErr == nil {
			firstErr = err // one store's failure never leaves every later store stale
		}
	}
	return changed, firstErr
}
