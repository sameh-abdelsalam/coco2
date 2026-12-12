package billing

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
)

// ErrRefund: the payment is not paid, or the amount is more than what is left to refund.
var ErrRefund = errors.New("billing: refund not allowed")

// Refund records money sent back for a paid subscription payment (owner 2026-12-11, the way large
// platforms do it): the refund itself is made in EasyKash; here it is recorded, and a full refund
// takes the plan's months off the subscription (ending it now at the latest). It returns whether
// the payment is now refunded in full.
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
			if _, err := tx.Exec(ctx, `UPDATE tenants SET paid_until = GREATEST(paid_until - make_interval(months => $2), NOW()) WHERE id = $1`, tid, months); err != nil {
				return err
			}
		}
		detail := fmt.Sprintf("%d ج.م", egp)
		if full {
			detail += "، استرداد كامل: خُصمت مدة الباقة"
		}
		_, err = tx.Exec(ctx, `INSERT INTO platform_actions (tenant_id, action, detail, by_who) VALUES ($1, 'refunded', $2, $3)`, tid, detail, by)
		return err
	})
	if err == nil {
		events.Publish(tid, "subscription.changed", nil)
	}
	return full, err
}

// SetService turns one service on or off for a store and logs it.
func (s *Store) SetService(ctx context.Context, tid uuid.UUID, service string, on bool, by string) error {
	var exists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM tenants WHERE id = $1)`, tid).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return ErrNoStore
	}
	q := `INSERT INTO store_services_off (tenant_id, service) VALUES ($1, $2) ON CONFLICT DO NOTHING`
	action := "service_off"
	if on {
		q, action = `DELETE FROM store_services_off WHERE tenant_id = $1 AND service = $2`, "service_on"
	}
	if _, err := s.pool.Exec(ctx, q, tid, service); err != nil {
		return err
	}
	return s.LogAction(ctx, tid, action, service, by)
}
