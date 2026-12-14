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
}

func NewWorker(pool *pgxpool.Pool, sender *Sender) *Worker {
	return &Worker{pool: pool, sender: sender}
}

// RunOnce does one round for every store; coco-worker calls it every few seconds.
func (w *Worker) RunOnce(ctx context.Context) error {
	rows, err := w.pool.Query(ctx, `SELECT t.id FROM tenants t WHERE `+db.StoreOpen)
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
	var errs []error
	for _, tid := range tenants {
		if err := w.runTenant(ctx, tid, time.Now()); err != nil {
			errs = append(errs, fmt.Errorf("tenant %s: %w", tid, err))
		}
	}
	return errors.Join(errs...)
}

type queued struct {
	id       uuid.UUID
	platform string
	attempts int
	ev       Event
}

func (w *Worker) runTenant(ctx context.Context, tid uuid.UUID, now time.Time) error {
	var cfg Config
	var due []queued
	// Queue new signals and claim the due events (the claim moves next_at ahead, so a second
	// worker never sends the same event while this one does).
	err := db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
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
	if err != nil || len(due) == 0 {
		return err
	}
	for _, q := range due {
		if !cfg.SendsFromServer(q.platform) {
			// Switched off (or the token was removed) after queueing is not a refusal: the event
			// waits and goes out when the merchant turns it back on. Only an event too old for
			// the platforms to accept (7 days) fails, with the reason.
			if q.ev.Time.Before(time.Now().Add(-7 * 24 * time.Hour)) {
				if err := w.record(ctx, tid, q, &PermanentError{Msg: "الإرسال من المنصة متوقف لهذه المنصة، أو رمز الوصول غير محفوظ، ومرّ على الحدث أكثر من 7 أيام."}, time.Now()); err != nil {
					return err
				}
				continue
			}
			if err := db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
				_, err := tx.Exec(ctx, `UPDATE ad_events SET next_at = $3, error = $4 WHERE tenant_id = $1 AND id = $2`,
					tid, q.id, time.Now().Add(30*time.Minute), "ينتظر: الإرسال من المنصة متوقف لهذه المنصة، أو رمز الوصول غير محفوظ.")
				return err
			}); err != nil {
				return err
			}
			continue
		}
		sendErr := w.sender.Send(ctx, q.platform, cfg.Pixel(q.platform), q.ev)
		if err := w.record(ctx, tid, q, sendErr, time.Now()); err != nil {
			return err
		}
	}
	return nil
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
