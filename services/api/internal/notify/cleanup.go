package notify

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
)

// Cleanup deletes old notifications (owner, 2026-12-14), so the bell stays fast: one read by
// someone after 90 days, any one after 180. Their read rows go with them. Runs hourly in the worker.
func Cleanup(ctx context.Context, pool *pgxpool.Pool) error {
	rows, err := pool.Query(ctx, `SELECT id FROM tenants`)
	if err != nil {
		return err
	}
	tenants, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return err
	}
	var firstErr error
	for _, tid := range tenants {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `DELETE FROM notifications n WHERE n.tenant_id = $1 AND (n.created_at < NOW() - INTERVAL '180 days'
				OR (n.created_at < NOW() - INTERVAL '90 days' AND EXISTS (SELECT 1 FROM notification_reads nr WHERE nr.notification_id = n.id)))`, tid)
			return err
		}); err != nil && firstErr == nil {
			firstErr = err // one store's failure must not leave every later store uncleaned
		}
	}
	return firstErr
}
