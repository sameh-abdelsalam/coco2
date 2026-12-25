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

// lockCustomer makes two orders of one customer wait for each other before their cases are read.
func lockCustomer(ctx context.Context, tx pgx.Tx, tid uuid.UUID, phone string) error {
	_, err := tx.Exec(ctx, `SELECT 1 FROM customers WHERE tenant_id = $1 AND phone_digits = $2 FOR UPDATE`, tid, phone)
	return err
}

// owedFor reads what a customer owes from earlier returns that no order carries, with what
// orderNumber itself still carries.
func owedFor(ctx context.Context, tx pgx.Tx, tid uuid.UUID, phone, orderNumber string) (owed money.Piasters, err error) {
	err = tx.QueryRow(ctx, `SELECT COALESCE(SUM(GREATEST(customer_share_piasters + surcharge_piasters - paid_by_customer_piasters, 0)), 0)::bigint
		FROM return_cases WHERE tenant_id = $1 AND money_status = 'carried_forward' AND carried_to_order IN ('', $3) AND customer_phone_digits = $2`,
		tid, phone, orderNumber).Scan(&owed)
	return owed, err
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

// keepsCarried says an order that ended still holds its carried amount: a lost shipment to be sent
// again takes it along, and a full payment the store keeps has settled it.
func keepsCarried(o FullOrder, rules RuleContext) bool {
	if o.DeliveryStatus == "lost" && o.Lost != nil && o.Lost.Resolution == "resend" {
		return true
	}
	return MoneySummary(o).Net >= o.Total && RefundDue(o, rules) == 0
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
	if err := lockCustomer(s.ctx, s.tx, s.tid, phone); err != nil {
		return err
	}
	owed, err := owedFor(s.ctx, s.tx, s.tid, phone, o.OrderNumber)
	if err != nil {
		return err
	}
	if change := owed - o.PreviousDue; change != 0 {
		// The same rule as an edit: money above the total would sit there with no refund due.
		if net := MoneySummary(*o).Net; change < 0 && net > o.Total+change {
			return refuse("سُدّد المستحق السابق على العميل بعيدًا عن هذا الطلب، فأصبح ما دفعه (%s) أكبر من الإجمالي الجديد (%s). رُدّ المبلغ للعميل أولًا ثم أعد فتح الطلب.",
				net.Format(), (o.Total + change).Format())
		}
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
