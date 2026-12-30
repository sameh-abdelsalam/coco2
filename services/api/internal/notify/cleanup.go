package notify

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
)

// Cleanup deletes old notifications (owner, 2026-12-14), so the bell stays fast: one read by
// someone after 90 days, any one after 180. Their read rows go with them. Runs hourly in the worker.
func Cleanup(ctx context.Context, pool *pgxpool.Pool) error {
	return db.CleanStores(ctx, pool, `DELETE FROM notifications n WHERE n.tenant_id = $1 AND (n.created_at < NOW() - INTERVAL '180 days'
		OR (n.created_at < NOW() - INTERVAL '90 days' AND EXISTS (SELECT 1 FROM notification_reads nr WHERE nr.notification_id = n.id)))`)
}
