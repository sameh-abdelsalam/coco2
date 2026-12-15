package billing

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
)

// ErrRefund: the payment is not paid, or the amount is more than what is left to refund.
var ErrRefund = errors.New("billing: refund not allowed")

// Refund records money sent back for a paid subscription payment (owner 2026-12-11, the way large
// platforms do it): the refund itself is made in EasyKash; here it is recorded, and a full refund
// takes back what is left of the time this payment bought, and only that: a plan bought after it
// keeps its whole length and moves earlier. It returns whether the payment is now refunded in full.
func (s *Store) Refund(ctx context.Context, tid, pid uuid.UUID, egp int, by string) (bool, error) {
	if egp <= 0 {
		return false, ErrRefund
	}
	full := false
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var paid, refunded int64
		var months int
		err := tx.QueryRow(ctx, `SELECT amount_piasters, refunded_piasters, months FROM subscription_payments
			WHERE tenant_id = $1 AND id = $2 AND status = 'paid' FOR UPDATE`, tid, pid).Scan(&paid, &refunded, &months)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrRefund
		}
		if err != nil {
			return err
		}
		add := int64(egp) * 100
		if refunded+add > paid {
			return ErrRefund
		}
		if _, err := tx.Exec(ctx, `UPDATE subscription_payments SET refunded_piasters = refunded_piasters + $3, refunded_at = NOW()
			WHERE tenant_id = $1 AND id = $2`, tid, pid, add); err != nil {
			return err
		}
		full = refunded+add == paid
		if full {
			if err := takeBackPeriod(ctx, tx, tid, pid, months); err != nil {
				return err
			}
		}
		detail := fmt.Sprintf("%d ج.م", egp)
		if full {
			detail += "، استرداد كامل: خُصم الباقي من مدة الباقة"
		}
		_, err = tx.Exec(ctx, `INSERT INTO platform_actions (tenant_id, action, detail, by_who) VALUES ($1, 'refunded', $2, $3)`, tid, detail, by)
		return err
	})
	if err == nil {
		events.Publish(tid, "subscription.changed", nil)
	}
	return full, err
}

// periodStart is where a new plan starts: the end of what the store already has, or now. The store's
// row stays locked until the end of the transaction.
func periodStart(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (time.Time, error) {
	var from time.Time
	err := tx.QueryRow(ctx, `SELECT GREATEST(COALESCE(paid_until, NOW()), NOW()) FROM tenants WHERE id = $1 FOR UPDATE`, tid).Scan(&from)
	return from, err
}

// takeBackPeriod removes the unused part of one refunded payment's stretch: the store's end and
// every stretch after it move earlier by exactly that much. The store then reads as what it still
// has: another plan, or a free trial that was running before.
func takeBackPeriod(ctx context.Context, tx pgx.Tx, tid, pid uuid.UUID, months int) error {
	var unused *float64
	var to *time.Time
	if _, err := periodStart(ctx, tx, tid); err != nil {
		return err
	}
	if err := tx.QueryRow(ctx, `SELECT period_to, EXTRACT(EPOCH FROM GREATEST(period_to - GREATEST(period_from, NOW()), INTERVAL '0'))::float8
		FROM subscription_payments WHERE tenant_id = $1 AND id = $2`, tid, pid).Scan(&to, &unused); err != nil {
		return err
	}
	if to == nil || unused == nil { // paid before stretches were kept
		_, err := tx.Exec(ctx, `UPDATE tenants SET paid_until = GREATEST(paid_until - make_interval(months => $2), NOW()) WHERE id = $1`, tid, months)
		return err
	}
	if *unused == 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `UPDATE subscription_payments SET
		period_from = CASE WHEN id = $2 THEN period_from ELSE period_from - make_interval(secs => $4) END,
		period_to = period_to - make_interval(secs => $4)
		WHERE tenant_id = $1 AND status = 'paid' AND (id = $2 OR period_from >= $3)`, tid, pid, *to, *unused); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `UPDATE tenants SET paid_until = GREATEST(paid_until - make_interval(secs => $2), NOW()),
		period_kind = COALESCE((SELECT CASE WHEN p.method = 'platform' THEN 'manual' ELSE 'paid' END FROM subscription_payments p
			WHERE p.tenant_id = $1 AND p.status = 'paid' AND p.id <> $3 AND COALESCE(p.period_to, 'infinity') > NOW()
				AND (p.amount_piasters = 0 OR p.refunded_piasters < p.amount_piasters)
			ORDER BY p.period_from NULLS FIRST LIMIT 1),
			CASE WHEN paid_until - make_interval(secs => $2) > NOW() THEN 'trial' ELSE period_kind END)
		WHERE id = $1`, tid, *unused, pid)
	return err
}
