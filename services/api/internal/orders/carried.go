package orders

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/platform/money"
)

// The amount a customer owes from an earlier return, added to their next order (carried forward).
// The order collects it only when it reaches the customer: cancelled, refused, lost or deleted
// before that, the amount is owed again and waits for the order after it.

// markCarriedCases links the earlier cases whose amount is added to this new order (carried forward).
func markCarriedCases(ctx context.Context, tx pgx.Tx, tid uuid.UUID, phone, orderNumber string) error {
	_, err := tx.Exec(ctx, `UPDATE return_cases SET carried_to_order = $3 WHERE tenant_id = $1
		AND money_status = 'carried_forward' AND carried_to_order = ''
		AND customer_phone_digits = $2`, tid, phone, orderNumber)
	return err
}

// freeCarriedCases unlinks the cases this order did not collect.
func freeCarriedCases(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o FullOrder) error {
	if o.PreviousDue <= 0 {
		return nil
	}
	_, err := tx.Exec(ctx, `UPDATE return_cases SET carried_to_order = '' WHERE tenant_id = $1
		AND money_status = 'carried_forward' AND carried_to_order = $2`, tid, o.OrderNumber)
	return err
}

// endedUncollected is an order that will never collect anything at the door.
func endedUncollected(deliveryStatus string) bool {
	return deliveryStatus == "cancelled_before_ship" || deliveryStatus == "delivery_refused" || deliveryStatus == "lost"
}

// carryAgain links a reopened order to what its customer still owes now: the amount may have been
// paid, waived or added to another order since, and then it leaves this order's total.
func carryAgain(s *step) error {
	o := &s.order
	// A delivered order that is reopened kept its cases linked: they were never freed.
	if o.PreviousDue <= 0 || !endedUncollected(s.before.DeliveryStatus) {
		return nil
	}
	phone := customers.NormalizePhone(o.CustomerPhone)
	var owed money.Piasters
	if err := s.tx.QueryRow(s.ctx, `SELECT COALESCE(SUM(GREATEST(customer_share_piasters + surcharge_piasters - paid_by_customer_piasters, 0)), 0)::bigint
		FROM return_cases WHERE tenant_id = $1 AND money_status = 'carried_forward' AND carried_to_order = '' AND customer_phone_digits = $2`,
		s.tid, phone).Scan(&owed); err != nil {
		return err
	}
	if change := owed - o.PreviousDue; change != 0 {
		o.PreviousDue, o.Total = owed, o.Total+change
		if o.Pricing != nil {
			p := *o.Pricing
			p.Carried, p.Total = owed, o.Total
			o.Pricing = &p
		}
		s.log("money", "المستحق على العميل من مرتجع سابق أصبح "+owed.Format()+"، والإجمالي "+o.Total.Format())
	}
	return markCarriedCases(s.ctx, s.tx, s.tid, phone, o.OrderNumber)
}
