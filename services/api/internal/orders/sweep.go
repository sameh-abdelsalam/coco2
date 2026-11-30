package orders

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/db"
)

// Sweep runs the timed order jobs for every store, the work the dashboard's watcher did every 15
// seconds while it was open: match waiting transfers with the phone's messages and fail the ones
// past their waiting time, send automatic transfer reminders, and handle WhatsApp reply times and
// the optional auto cancel.
// Run by koko-worker. Each store is locked for the sweep, so several workers never do a store twice.
func (s *Store) Sweep(ctx context.Context) error {
	tenants, err := s.tenantIDs(ctx)
	if err != nil {
		return err
	}
	now := s.now()
	var firstErr error
	for _, tid := range tenants {
		err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
			var mine bool
			if err := tx.QueryRow(ctx, `SELECT pg_try_advisory_xact_lock(hashtext('orders-sweep:' || $1))`, tid.String()).Scan(&mine); err != nil || !mine {
				return err
			}
			// A store with nothing waiting costs this one query (audit A22).
			var open bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM orders WHERE tenant_id = $1 AND (
				transfer->>'state' IN ('awaiting', 'checking', 'failed')
				OR (delivery_status = 'new' AND COALESCE(confirmation->>'sentAt', '') <> '')))`, tid).Scan(&open); err != nil || !open {
				return err
			}
			if err := s.matchTransfers(ctx, tx, tid); err != nil {
				return err
			}
			if err := s.autoRemindTransfers(ctx, tx, tid, now); err != nil {
				return err
			}
			if err := s.expireTransfers(ctx, tx, tid, now); err != nil {
				return err
			}
			return s.expireConfirmations(ctx, tx, tid, now)
		})
		if err != nil {
			// One store's problem never stops the timers of the stores after it (audit A22).
			firstErr = errors.Join(firstErr, fmt.Errorf("store %s: %w", tid, err))
		}
	}
	return firstErr
}

// tenantIDs lists the stores. The tenants table has no row security; it holds no merchant data.
func (s *Store) tenantIDs(ctx context.Context) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT id FROM tenants ORDER BY created_at`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// SweepEvery is how often koko-worker sweeps (the dashboard's watcher ran every 15 seconds).
const SweepEvery = 15 * time.Second
