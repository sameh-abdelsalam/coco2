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

// Sweep runs the timed order jobs, the work the dashboard's watcher did every 15 seconds while it
// was open: match waiting transfers with the phone's messages and fail the ones past their waiting
// time, send automatic transfer reminders, and handle WhatsApp reply times, reminders and the
// optional auto cancel.
// Run by koko-worker. It reads only the stores listed in orders_sweep_due (migration 0082, kept by
// a trigger), and every FullSweepEvery every store, which catches a mark the lock-free trigger
// missed. Each store is locked for the sweep, so several workers never do a store twice.
func (s *Store) Sweep(ctx context.Context) error {
	now := s.now()
	due, err := s.sweepDue(ctx)
	if err != nil {
		return err
	}
	tenants := due
	if last := s.lastFullSweep.Load(); last == 0 || now.Sub(time.Unix(0, last)) >= FullSweepEvery {
		if tenants, err = s.tenantIDs(ctx); err != nil {
			return err
		}
		s.lastFullSweep.Store(now.UnixNano())
	}
	listed := make(map[uuid.UUID]bool, len(due))
	for _, tid := range due {
		listed[tid] = true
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
			if !listed[tid] { // found by the full pass: listed from now on
				if _, err := tx.Exec(ctx, `INSERT INTO orders_sweep_due (tenant_id) VALUES ($1) ON CONFLICT DO NOTHING`, tid); err != nil {
					return err
				}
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
		if err == nil && !open && listed[tid] {
			err = s.clearSweepDue(ctx, tid)
		}
		if err != nil {
			// One store's problem never stops the timers of the stores after it (audit A22).
			firstErr = errors.Join(firstErr, fmt.Errorf("store %s: %w", tid, err))
		}
	}
	return firstErr
}

// FullSweepEvery is how often the sweep opens every store, not only the listed ones.
const FullSweepEvery = 10 * time.Minute

// sweepDue lists the stores with due orders, the longest listed first.
func (s *Store) sweepDue(ctx context.Context) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT tenant_id FROM orders_sweep_due ORDER BY since`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
}

// clearSweepDue takes a store off the list in its own short transaction (an order write that marks
// it meanwhile waits only for this), and lists it again when an order became due in between.
func (s *Store) clearSweepDue(ctx context.Context, tid uuid.UUID) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM orders_sweep_due WHERE tenant_id = $1`, tid); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO orders_sweep_due (tenant_id) SELECT $1::uuid
			WHERE EXISTS (SELECT 1 FROM orders WHERE tenant_id = $1 AND sweep_due) ON CONFLICT DO NOTHING`, tid)
		return err
	})
}

// tenantIDs lists the stores. The tenants table has no row security; it holds no merchant data.
func (s *Store) tenantIDs(ctx context.Context) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT id FROM tenants ORDER BY created_at`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
}

// SweepEvery is how often koko-worker sweeps (the dashboard's watcher ran every 15 seconds).
const SweepEvery = 15 * time.Second
