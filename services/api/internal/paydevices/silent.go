package paydevices

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/notify"
)

// silentAfter: a working phone reports every 15 minutes, so 3 hours without a word means transfers
// are no longer read (switched off, no internet, or the system stopped the app).
const silentAfter = "3 hours"

// TellSilent notifies each store once for every silence of a phone it set up. Runs hourly in the worker.
func TellSilent(ctx context.Context, pool *pgxpool.Pool) error {
	rows, err := pool.Query(ctx, `SELECT id FROM tenants WHERE status = 'active'`)
	if err != nil {
		return err
	}
	tenants, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return err
	}
	var errs []error
	for _, tid := range tenants {
		if err := tellSilent(ctx, pool, tid); err != nil {
			errs = append(errs, fmt.Errorf("tenant %s: %w", tid, err)) // one store's failure never stops the others
		}
	}
	return errors.Join(errs...)
}

func tellSilent(ctx context.Context, pool *pgxpool.Pool, tid uuid.UUID) error {
	type phone struct {
		ID   uuid.UUID
		Name string
		Seen time.Time
	}
	return db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		// A member who signed in again later (new phone, app installed again) left the old one behind: it is
		// not silent. Nor is the phone of a member who was stopped.
		rows, err := tx.Query(ctx, `SELECT id, name, last_seen_at FROM pay_devices d WHERE tenant_id = $1 AND revoked_at IS NULL AND setup_at IS NOT NULL
			AND last_seen_at < NOW() - $2::interval AND last_seen_at > NOW() - $3::interval
			AND NOT EXISTS (SELECT 1 FROM pay_devices n WHERE n.tenant_id = $1 AND n.user_id = d.user_id AND n.created_at > d.created_at)
			AND EXISTS (SELECT 1 FROM users u WHERE u.tenant_id = $1 AND u.id = d.user_id AND u.active)`, tid, silentAfter, idleAfter)
		if err != nil {
			return err
		}
		phones, err := pgx.CollectRows(rows, pgx.RowToStructByPos[phone])
		if err != nil {
			return err
		}
		for _, p := range phones {
			// The last word heard names the silence: a phone that comes back and stops again tells again.
			if err := notify.AddInTx(ctx, tx, tid, notify.KindPayPhone, "هاتف كوكو باي توقف عن الاتصال",
				"لم يصل شيء من الهاتف «"+p.Name+"» منذ أكثر من 3 ساعات، فلا تُقرأ التحويلات الجديدة. افتح التطبيق وتأكد من الإنترنت.",
				"/payments/coco_pay", fmt.Sprintf("pay_phone:%s:%d", p.ID, p.Seen.Unix())); err != nil {
				return err
			}
		}
		return nil
	})
}
