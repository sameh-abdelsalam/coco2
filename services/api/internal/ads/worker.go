package ads

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
)

// MaxAttempts: an event that still fails after this many tries is marked failed with its reason.
const MaxAttempts = 6

// batch is how many events one store sends per run.
const batch = 50

// claimLease must outlast the whole batch: 50 events sent one by one, each up to the 15s
// client timeout, is over 12 minutes; at 5 minutes a second worker claimed the tail and the
// platforms received those events twice.
const claimLease = 15 * time.Minute

// Worker queues the order signals and sends the queued events of every store.
type Worker struct {
	pool   *pgxpool.Pool
	sender *Sender
	due    db.DueList
}

// eventsWaiting and ordersMoved are what keeps a store on ads_due: an event to send, or an order
// that changed since the last look (QueueSignals looks a minute back, and so does this).
const (
	eventsWaiting = `EXISTS (SELECT 1 FROM ad_events WHERE tenant_id = $1 AND status = 'pending')`
	// Only the newest change is read (index orders_updated): as a join it read every order of the
	// store (load test 2026-12-25). An order of another channel costs one empty look.
	ordersMoved = `COALESCE((SELECT o.updated_at FROM orders o WHERE o.tenant_id = $1 ORDER BY o.updated_at DESC LIMIT 1)
		> (SELECT m.checked_at - INTERVAL '1 minute' FROM ad_signal_marks m WHERE m.tenant_id = $1), false)`
)

func NewWorker(pool *pgxpool.Pool, sender *Sender) *Worker {
	return &Worker{pool: pool, sender: sender, due: db.DueList{Table: "ads_due", Has: eventsWaiting + " OR " + ordersMoved}}
}

// RunOnce does one round for the stores with something to look at (ads_due); coco-worker calls it
// every few seconds and when an event is queued.
func (w *Worker) RunOnce(ctx context.Context) error {
	if err := w.due.Check(ctx, w.pool); err != nil {
		return err
	}
	tenants, err := w.due.Stores(ctx, w.pool, 0)
	if err != nil {
		return err
	}
	return errors.Join(db.EachStore(ctx, "ads store", tenants, func(ctx context.Context, tid uuid.UUID) error {
		sends, err := w.runTenant(ctx, tid, time.Now())
		has := w.due.Has
		if err == nil && !sends {
			has = eventsWaiting // no platform is on: its orders queue nothing
		}
		return errors.Join(err, w.due.Done(ctx, w.pool, tid, has))
	})...)
}

type queued struct {
	id       uuid.UUID
	platform string
	attempts int
	ev       Event
}

// runTenant does one store; sends says whether any platform is on.
func (w *Worker) runTenant(ctx context.Context, tid uuid.UUID, now time.Time) (sends bool, err error) {
	var cfg Config
	var due []queued
	// Queue new signals and claim the due events (the claim moves next_at ahead, so a second
	// worker never sends the same event while this one does).
	err = db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
		var err error
		if cfg, err = LoadConfig(ctx, tx, tid); err != nil {
			return err
		}
		if err := QueueSignals(ctx, tx, tid, cfg, now); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT id, platform, attempts, payload FROM ad_events
			WHERE tenant_id = $1 AND status = 'pending' AND next_at <= $2 ORDER BY next_at LIMIT $3 FOR UPDATE SKIP LOCKED`, tid, now, batch)
		if err != nil {
			return err
		}
		type unparsableEvent struct {
			id       uuid.UUID
			attempts int
			reason   string
		}
		var unparsable []unparsableEvent
		for rows.Next() {
			var q queued
			var raw []byte
			if err := rows.Scan(&q.id, &q.platform, &q.attempts, &raw); err != nil {
				rows.Close()
				return err
			}
			if err := json.Unmarshal(raw, &q.ev); err != nil {
				unparsable = append(unparsable, unparsableEvent{q.id, q.attempts,
					failMsg(fmt.Errorf("لا يمكن قراءة بيانات الحدث: %w", err))})
				continue
			}
			due = append(due, q)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		for _, f := range unparsable {
			// A payload this code can no longer parse can never send; fail it with the reason
			// instead of skipping it into a silent re-claim every run.
			if _, err := tx.Exec(ctx, `UPDATE ad_events SET status = 'failed', attempts = $3, error = $4
				WHERE tenant_id = $1 AND id = $2`, tid, f.id, f.attempts+1, f.reason); err != nil {
				return err
			}
		}
		for _, q := range due {
			if _, err := tx.Exec(ctx, `UPDATE ad_events SET next_at = $3 WHERE tenant_id = $1 AND id = $2`, tid, q.id, now.Add(claimLease)); err != nil {
				return err
			}
		}
		return nil
	})
	sends = cfg.sends()
	if err != nil || len(due) == 0 {
		return sends, err
	}
	defer events.Publish(tid, "ads.changed", nil) // the open log shows the answers
	began := time.Now()
	for i, q := range due {
		if time.Since(began) > db.StoreTurn {
			return sends, w.putBack(ctx, tid, due[i:])
		}
		if !cfg.SendsFromServer(q.platform) {
			// Switched off (or the token was removed) after queueing is not a refusal: the event
			// waits and goes out when the merchant turns it back on. Only an event too old for
			// the platforms to accept (7 days) fails, with the reason.
			if q.ev.Time.Before(time.Now().Add(-7 * 24 * time.Hour)) {
				if err := w.record(ctx, tid, q, &PermanentError{Msg: "الإرسال من المنصة متوقف لهذه المنصة، أو رمز الوصول غير محفوظ، ومرّ على الحدث أكثر من 7 أيام."}, time.Now()); err != nil {
					return sends, err
				}
				continue
			}
			if err := db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
				_, err := tx.Exec(ctx, `UPDATE ad_events SET next_at = $3, error = $4 WHERE tenant_id = $1 AND id = $2`,
					tid, q.id, time.Now().Add(30*time.Minute), "ينتظر: الإرسال من المنصة متوقف لهذه المنصة، أو رمز الوصول غير محفوظ.")
				return err
			}); err != nil {
				return sends, err
			}
			continue
		}
		sendErr := w.sender.Send(ctx, q.platform, cfg.Pixel(q.platform), q.ev)
		if err := w.record(ctx, tid, q, sendErr, time.Now()); err != nil {
			return sends, err
		}
	}
	return sends, nil
}

// putBack ends the claim of the events the store's turn did not reach: they are due again at once.
func (w *Worker) putBack(ctx context.Context, tid uuid.UUID, left []queued) error {
	ids := make([]uuid.UUID, len(left))
	for i, q := range left {
		ids[i] = q.id
	}
	return db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE ad_events SET next_at = NOW() WHERE tenant_id = $1 AND id = ANY($2) AND status = 'pending'`, tid, ids)
		return err
	})
}

// failMsg is the reason saved on an event, capped so one long platform answer cannot fill the log.
func failMsg(err error) string {
	// []rune replaces invalid UTF-8 from a platform answer, which PostgreSQL text would refuse.
	r := []rune(err.Error())
	if len(r) > 500 {
		r = r[:500]
	}
	return string(r)
}

// record saves the answer: sent, retried later with a growing wait, or failed with the reason.
func (w *Worker) record(ctx context.Context, tid uuid.UUID, q queued, sendErr error, now time.Time) error {
	return db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
		if sendErr == nil {
			_, err := tx.Exec(ctx, `UPDATE ad_events SET status = 'sent', attempts = attempts + 1, sent_at = $3, error = '' WHERE tenant_id = $1 AND id = $2`, tid, q.id, now)
			return err
		}
		var perm *PermanentError
		attempts := q.attempts + 1
		msg := failMsg(sendErr)
		if errors.As(sendErr, &perm) || attempts >= MaxAttempts {
			_, err := tx.Exec(ctx, `UPDATE ad_events SET status = 'failed', attempts = $3, error = $4 WHERE tenant_id = $1 AND id = $2`, tid, q.id, attempts, msg)
			return err
		}
		wait := time.Minute << attempts // 2, 4, 8, 16, 32 minutes
		_, err := tx.Exec(ctx, `UPDATE ad_events SET attempts = $3, error = $4, next_at = $5 WHERE tenant_id = $1 AND id = $2`, tid, q.id, attempts, msg, now.Add(wait))
		return err
	})
}
