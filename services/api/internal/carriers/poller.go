package carriers

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// Poller asks the companies about open shipments: the fallback for a push that never came and the
// only way for companies without pushes. Open shipments are asked every 30 minutes, failed
// attempts, returns and holds every 15; finished ones never.
type Poller struct {
	h       *Handler
	lastRun time.Time
}

func NewPoller(h *Handler) *Poller { return &Poller{h: h} }

// RunOnce runs at most once every five minutes (the worker ticks faster).
func (p *Poller) RunOnce(ctx context.Context) error {
	if time.Since(p.lastRun) < 5*time.Minute {
		return nil
	}
	p.lastRun = time.Now()
	rows, err := p.h.pool.Query(ctx, `SELECT id FROM tenants`)
	if err != nil {
		return err
	}
	var tenants []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		tenants = append(tenants, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	// One store's failure never stops the others, and it is reported, not swallowed: the worker
	// logs it, so a store whose shipments stopped updating is visible.
	return errors.Join(db.EachStore(ctx, "carriers store", tenants, p.pollTenant)...)
}

type openShipment struct {
	carrier, tracking string
	status            Status
	updated           time.Time
}

func (p *Poller) pollTenant(ctx context.Context, tid uuid.UUID) error {
	var due []openShipment
	err := db.WithTenantTx(ctx, p.h.pool, tid, func(tx pgx.Tx) error {
		// 200 a company: one that is disconnected or silent never stands in front of the others.
		rows, err := tx.Query(ctx, `SELECT carrier, tracking_number, status, updated_at FROM (
				SELECT carrier, tracking_number, status, updated_at, ROW_NUMBER() OVER (PARTITION BY carrier ORDER BY updated_at) AS place
				FROM carrier_shipments WHERE tenant_id = $1 AND status NOT IN ('delivered', 'returned', 'cancelled', 'lost_or_damaged')) open
			WHERE place <= 200 ORDER BY updated_at`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var s openShipment
			var st string
			if err := rows.Scan(&s.carrier, &s.tracking, &st, &s.updated); err != nil {
				return err
			}
			s.status = Status(st)
			if wait, ok := NextPoll(s.status); ok && time.Since(s.updated) >= wait {
				due = append(due, s)
			}
		}
		return rows.Err()
	})
	if err != nil {
		return err
	}
	// The company's credentials are read once per store and company, not once per shipment.
	type account struct {
		c    Carrier
		cr   Credentials
		env  string
		err  error
		ok   bool // the company answered in this pass
		slow int  // times in a row it did not answer in time
	}
	accounts := map[string]*account{}
	var errs []error
	for _, s := range due {
		a := accounts[s.carrier]
		if a == nil {
			a = &account{}
			a.c, a.cr, a.env, a.err = p.h.creds(ctx, tid, s.carrier)
			accounts[s.carrier] = a
		}
		c, cr, env, err := a.c, a.cr, a.env, a.err
		// Only moves the next ask of this shipment forward.
		later := func() {
			_ = db.WithTenantTx(ctx, p.h.pool, tid, func(tx pgx.Tx) error {
				_, err := tx.Exec(ctx, `UPDATE carrier_shipments SET updated_at = NOW() WHERE tenant_id = $1 AND carrier = $2 AND tracking_number = $3`, tid, s.carrier, s.tracking)
				return err
			})
		}
		if c == nil || err != nil {
			continue // not asked: it keeps its place
		}
		callCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
		sh, err := c.Get(callCtx, cr, env, s.tracking)
		cancel()
		if err != nil {
			p.h.markIfReconnect(ctx, tid, c.ID(), env, err)
			later() // whatever the reason, the others come before it next time
			if errors.Is(err, context.DeadlineExceeded) {
				if a.slow++; a.slow == 3 {
					a.err = err // the company itself does not answer: the rest wait for the next pass
				}
			}
			continue
		}
		a.slow = 0
		if !a.ok {
			a.ok = true
			if err := p.h.store.MarkWorking(ctx, tid, c.ID(), env); err != nil {
				errs = append(errs, err)
			}
		}
		ev := Event{At: time.Now().UTC(), Status: sh.Status}
		if sh.Status == s.status || sh.Status == Unknown {
			later() // nothing new
			continue
		}
		var collected = &sh.COD
		if sh.Status != Delivered || sh.COD == 0 {
			collected = nil
		}
		if err := p.h.recordEvent(ctx, tid, s.carrier, s.tracking, ev, collected, false); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}
