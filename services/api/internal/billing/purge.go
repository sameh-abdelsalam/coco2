package billing

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// A stopped store is closed 3 days after its end (db.StoreState) and deleted 30 days after closing,
// 90 if it ever paid (owner 2026-12-11). Counted from paid_until.
const (
	purgeTrial = `INTERVAL '33 days'`
	purgePaid  = `INTERVAL '93 days'`
)

// purgeDue: closed stores past their keeping time. A store the platform suspended is left to the platform.
// A blocked store goes 30 days after it was blocked, whatever its subscription.
const purgeCond = `((t.status NOT IN ('suspended', 'blocked') AND t.paid_until IS NOT NULL
	AND t.paid_until <= NOW() - CASE WHEN EXISTS (SELECT 1 FROM subscription_payments sp WHERE sp.tenant_id = t.id AND sp.status = 'paid')
		THEN ` + purgePaid + ` ELSE ` + purgeTrial + ` END)
	OR (t.status = 'blocked' AND t.blocked_at <= NOW() - INTERVAL '30 days'))`

const purgeDue = `SELECT t.id FROM tenants t WHERE ` + purgeCond + ` LIMIT 50`

// ObjectDeleter removes one stored image (objectstore.Client); nil when image storage is off.
type ObjectDeleter interface {
	Delete(ctx context.Context, key string) error
}

// PurgeStores deletes every store due, with all its records (each table cascades from tenants) and
// its images. It returns how many stores were deleted.
func (s *Store) PurgeStores(ctx context.Context, images ObjectDeleter) (int, error) {
	var due []uuid.UUID
	if err := s.platformTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, purgeDue)
		if err != nil {
			return err
		}
		due, err = pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
		return err
	}); err != nil {
		return 0, err
	}
	n := 0
	var errs []error
	for _, tid := range due {
		ok, err := s.purgeStore(ctx, tid, images, purgeCond, "system")
		if err != nil {
			errs = append(errs, fmt.Errorf("store %s: %w", tid, err))
		}
		if ok {
			n++
		}
	}
	return n, errors.Join(errs...)
}

// DeleteStore deletes one store now, from the platform panel (owner 2026-12-14): every record and
// image of it here. What it made outside (Meta templates, ads, pages) is left as it is.
func (s *Store) DeleteStore(ctx context.Context, tid uuid.UUID, images ObjectDeleter, by string) error {
	ok, err := s.purgeStore(ctx, tid, images, "TRUE", by)
	if err == nil && !ok {
		return ErrNoStore
	}
	return err
}

// purgeStore deletes the store when cond (SQL on alias t) still holds, with its images.
func (s *Store) purgeStore(ctx context.Context, tid uuid.UUID, images ObjectDeleter, cond, by string) (bool, error) {
	var keys []string
	if err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT key FROM uploaded_images WHERE tenant_id = $1 AND key <> ''
			UNION SELECT thumb_key FROM uploaded_images WHERE tenant_id = $1 AND thumb_key <> ''`, tid)
		if err != nil {
			return err
		}
		keys, err = pgx.CollectRows(rows, pgx.RowTo[string])
		return err
	}); err != nil {
		return false, err
	}
	deleted := false
	if err := s.platformTx(ctx, func(tx pgx.Tx) error {
		// Checked again in the same statement: a payment that just came in keeps the store.
		tag, err := tx.Exec(ctx, `DELETE FROM tenants t WHERE t.id = $1 AND `+cond, tid)
		if err != nil {
			return err
		}
		deleted = tag.RowsAffected() == 1
		if !deleted {
			return nil
		}
		if _, err := tx.Exec(ctx, `INSERT INTO platform_actions (tenant_id, action, by_who) VALUES ($1, 'deleted', $2)`, tid, by); err != nil {
			return err
		}
		// The platform-wide phone rating keeps no store id link: its rows of this store go too.
		if _, err := tx.Exec(ctx, `DELETE FROM phone_outcomes WHERE tenant_id = $1`, tid); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `DELETE FROM phone_blocks WHERE tenant_id = $1`, tid); err != nil || s.onDelete == nil {
			return err
		}
		return s.onDelete(ctx, tid)
	}); err != nil || !deleted {
		return false, err
	}
	if images == nil {
		return true, nil
	}
	var errs []error
	for _, k := range keys {
		if err := images.Delete(ctx, k); err != nil {
			errs = append(errs, err)
		}
	}
	return true, errors.Join(errs...)
}
