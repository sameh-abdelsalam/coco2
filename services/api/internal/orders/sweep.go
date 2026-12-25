package orders

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// Sweep runs the timed order jobs, the work the dashboard's watcher did every 15 seconds while it
// was open: match waiting transfers with the phone's messages and fail the ones past their waiting
// time, send automatic transfer reminders, and handle WhatsApp reply times, reminders and the
// optional auto cancel.
// Run by coco-worker, only for the stores listed in orders_sweep_due (migration 0082, kept by a
// trigger; db.DueList). Each store is locked for the sweep, so several workers never do a store twice.
func (s *Store) Sweep(ctx context.Context) error {
	now := s.now()
	if err := s.sweepDue.Check(ctx, s.pool); err != nil {
		return err
	}
	tenants, err := s.sweepDue.Stores(ctx, s.pool, 0)
	if err != nil {
		return err
	}
	var firstErr error
	for _, tid := range tenants {
		open := false
		err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
			var mine bool
			if err := tx.QueryRow(ctx, `SELECT pg_try_advisory_xact_lock(hashtext('orders-sweep:' || $1))`, tid.String()).Scan(&mine); err != nil || !mine {
				open = true // another worker has it now: keep it listed
				return err
			}
			// A store with nothing waiting costs this one query (audit A22).
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM orders WHERE tenant_id = $1 AND sweep_due)`, tid).Scan(&open); err != nil || !open {
				return err
			}
			if err := s.releaseDue(ctx, tx, tid, now); err != nil {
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
			if err := s.remindConfirmations(ctx, tx, tid, now); err != nil {
				return err
			}
			return s.expireConfirmations(ctx, tx, tid, now)
		})
		if err == nil && !open {
			err = s.sweepDue.Done(ctx, s.pool, tid, s.sweepDue.Has)
		}
		if err != nil {
			// One store's problem never stops the timers of the stores after it (audit A22).
			firstErr = errors.Join(firstErr, fmt.Errorf("store %s: %w", tid, err))
		}
	}
	return firstErr
}

// SweepEvery is how often coco-worker sweeps (the dashboard's watcher ran every 15 seconds).
const SweepEvery = 15 * time.Second
