package carriers

import (
	"context"
	"errors"
	"net"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// An attempt is kept before the company is called and removed once its answer is known, so no
// database transaction stays open during the call and a lost answer never becomes two shipments.

var (
	// errShipping: another request is creating this order's shipment right now.
	errShipping = errors.New("shipment is being created")
	// errUnsure: an earlier try got no answer; the company may have created the shipment.
	errUnsure = errors.New("an earlier shipment has no known answer")
)

// attemptRuns is longer than the request's own time limit: an older attempt is not running any more.
const attemptRuns = time.Minute

// live is the order's shipment that is not cancelled, if any; with errUnsure, the company of the try.
type live struct{ carrier, tracking string }

// claim starts an attempt for the order, or says why not: its shipment exists, one is being created,
// or an earlier answer was lost and the merchant has not checked it (checked true: nothing is there).
func (h *Handler) claim(ctx context.Context, tid uuid.UUID, orderID, carrier string, checked bool) (live, error) {
	var have live
	err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('carrier-ship:' || $1::text || ':' || $2))`, tid, orderID); err != nil {
			return err
		}
		err := tx.QueryRow(ctx, `SELECT carrier, tracking_number FROM carrier_shipments WHERE tenant_id = $1 AND order_id = coco_uuid($2) AND status <> 'cancelled' ORDER BY created_at LIMIT 1`,
			tid, orderID).Scan(&have.carrier, &have.tracking)
		if err == nil || !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		var running bool
		var tried string
		err = tx.QueryRow(ctx, `SELECT carrier, started_at > NOW() - make_interval(secs => $3) FROM carrier_ship_attempts WHERE tenant_id = $1 AND order_id = coco_uuid($2)`,
			tid, orderID, attemptRuns.Seconds()).Scan(&tried, &running)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
		case err != nil:
			return err
		case running:
			return errShipping
		case !checked:
			have.carrier = tried
			return errUnsure
		}
		_, err = tx.Exec(ctx, `INSERT INTO carrier_ship_attempts (tenant_id, order_id, carrier) VALUES ($1, coco_uuid($2), $3)
			ON CONFLICT (tenant_id, order_id) DO UPDATE SET carrier = EXCLUDED.carrier, started_at = NOW()`, tid, orderID, carrier)
		return err
	})
	return have, err
}

func endAttempt(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string) error {
	_, err := tx.Exec(ctx, `DELETE FROM carrier_ship_attempts WHERE tenant_id = $1 AND order_id = coco_uuid($2)`, tid, orderID)
	return err
}

// release ends an attempt that made no shipment. An unsure one is kept, aged so it reads as not
// running: the merchant is asked to check at once instead of waiting a minute.
func (h *Handler) release(ctx context.Context, tid uuid.UUID, orderID string, unsure bool) error {
	return db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		if !unsure {
			return endAttempt(ctx, tx, tid, orderID)
		}
		_, err := tx.Exec(ctx, `UPDATE carrier_ship_attempts SET started_at = NOW() - make_interval(secs => $3) WHERE tenant_id = $1 AND order_id = coco_uuid($2)`,
			tid, orderID, attemptRuns.Seconds()+1)
		return err
	})
}

// errNotSent marks a failure before the shipment itself was sent (the order or the company's city
// list could not be read), errNoNumber an accepted shipment whose number never came.
var (
	errNotSent  = errors.New("shipment not sent")
	errNoNumber = errors.New("the company returned no tracking number")
)

// answerLost says whether the company may have created the shipment although the call failed: not
// when it refused, when nothing was sent, or when no connection to it was ever made.
func answerLost(err error) bool {
	if errors.Is(err, errNotSent) {
		return false
	}
	var op *net.OpError
	if errors.As(err, &op) && op.Op == "dial" {
		return false
	}
	return Retryable(err)
}
