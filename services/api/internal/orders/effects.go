package orders

import (
	"context"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/platform/money"
)

// Side effects of order steps on other records (collections, customers, damaged goods, carrier
// accounts), written in the same transaction as the order. Same as the helpers in engine.ts.

// CarrierQuote is what a shipment costs with a carrier and how the carrier is paid.
type CarrierQuote struct {
	Shipping, Pickup, Collection money.Piasters
	Billing                      string // deduct (from collections) | prepaid | invoice
	// Unpriced: the company has no price for the place, so the shipment cost is not known (2026-12-02).
	Unpriced bool
}

// CarrierBilling prices a shipment and charges the carrier account (prepaid balance or monthly
// invoice), returning the text for the activity log. main plugs the shipping apps' implementation
// in (internal/integrations); a store without one (tests, the worker's bare store) charges nothing.
type CarrierBilling interface {
	Quote(ctx context.Context, tx pgx.Tx, tid uuid.UUID, carrier, governorate, area string, due money.Piasters) (CarrierQuote, error)
	Charge(ctx context.Context, tx pgx.Tx, tid uuid.UUID, carrier string, cost money.Piasters) (text string, moved bool, err error)
}

type noCarrierBilling struct{}

func (noCarrierBilling) Quote(context.Context, pgx.Tx, uuid.UUID, string, string, string, money.Piasters) (CarrierQuote, error) {
	return CarrierQuote{Billing: "deduct"}, nil
}

func (noCarrierBilling) Charge(context.Context, pgx.Tx, uuid.UUID, string, money.Piasters) (string, bool, error) {
	return "", false, nil
}

// dropPendingCollection removes the order's cash line while it is still out for delivery.
func dropPendingCollection(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string) error {
	_, err := tx.Exec(ctx, `DELETE FROM collections WHERE tenant_id = $1 AND order_id = coco_uuid($2) AND status = 'out_for_delivery'`, tid, orderID)
	return err
}

// addCollection opens the cash line the carrier must collect.
func addCollection(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o FullOrder, holder, holderType string, amount, fees money.Piasters) error {
	_, err := tx.Exec(ctx, `INSERT INTO collections (tenant_id, order_id, order_number, customer_name, holder, holder_type,
		amount_piasters, fees_piasters, status) VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, 'out_for_delivery')`,
		tid, o.ID, o.OrderNumber, o.CustomerName, holder, holderType, amount, fees)
	return err
}

// settleCollection marks the open cash line as held by the carrier, or removes it when nothing
// was collected.
func settleCollection(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, collected money.Piasters, today string) error {
	if collected <= 0 {
		_, err := tx.Exec(ctx, `DELETE FROM collections WHERE tenant_id = $1 AND order_id = coco_uuid($2) AND status <> 'remitted'`, tid, orderID)
		return err
	}
	_, err := tx.Exec(ctx, `UPDATE collections SET status = 'held', amount_piasters = $3, collected_at = $4
		WHERE tenant_id = $1 AND order_id = coco_uuid($2) AND status <> 'remitted'`, tid, orderID, collected, today)
	return err
}

// recordCustomerOutcome keeps the customer's delivery record (and so their delivery rate) in step.
func recordCustomerOutcome(ctx context.Context, tx pgx.Tx, tid uuid.UUID, phone string, delivered bool) error {
	col := "refused_orders"
	if delivered {
		col = "delivered_orders"
	}
	_, err := tx.Exec(ctx, `UPDATE customers SET `+col+` = `+col+` + 1 WHERE tenant_id = $1 AND `+samePhone,
		tid, customers.NormalizePhone(phone))
	if err != nil {
		return err
	}
	return closeCustomerOrder(ctx, tx, tid, phone)
}

// addLostPieces records the pieces of a lost or damaged shipment on the damaged goods page.
func addLostPieces(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o FullOrder, reason, status, today string) error {
	for _, it := range o.Items {
		cost, err := catalog.UnitCostInTx(ctx, tx, tid, it.Name, it.Variant)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO damaged_items (tenant_id, product_name, variant, quantity, unit_cost_piasters,
			source, order_number, reason, item_date, status) VALUES ($1, $2, $3, $4, $5, 'shipping', $6, $7, $8, $9)`,
			tid, it.Name, it.Variant, it.Quantity, cost, o.OrderNumber, reason, today, status); err != nil {
			return err
		}
	}
	return nil
}

// claimLostPieces marks the order's lost pieces as compensated.
func claimLostPieces(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderNumber string) error {
	_, err := tx.Exec(ctx, `UPDATE damaged_items SET status = 'claimed' WHERE tenant_id = $1 AND order_number = $2
		AND source = 'shipping' AND status = 'pending'`, tid, orderNumber)
	return err
}

// markCasesRefunded closes the order's return cases that waited for a refund.
func markCasesRefunded(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string) error {
	_, err := tx.Exec(ctx, `UPDATE return_cases SET money_status = 'refunded' WHERE tenant_id = $1
		AND order_id = coco_uuid($2) AND money_status = 'refund_pending'`, tid, orderID)
	return err
}

// samePhone matches a customer by phone digits ($2 holds the normalized number).
const samePhone = `phone_digits = $2`

// saveOrderCustomer keeps the customers page in step with the orders (owner, 2026-11-26): a new
// phone number becomes a customer with the order's details, and an existing customer gets one more
// open order and any detail that was still empty. Called after fillCustomerRecord, so the order
// shows the customer's history before this order.
func saveOrderCustomer(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o FullOrder, number string) error {
	phone := customers.NormalizePhone(o.CustomerPhone)
	if phone == "" {
		return nil
	}
	tag, err := tx.Exec(ctx, `UPDATE customers SET open_orders = open_orders + 1,
		alt_phone = CASE WHEN alt_phone = '' THEN $3 ELSE alt_phone END,
		governorate = CASE WHEN governorate = '' THEN $4 ELSE governorate END,
		address = CASE WHEN address = '' THEN $5 ELSE address END
		WHERE tenant_id = $1 AND `+samePhone, tid, phone, customers.NormalizePhone(o.CustomerAltPhone), o.CustomerGovernorate, orderAddress(o))
	if err != nil || tag.RowsAffected() > 0 {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO customers (tenant_id, name, phone, alt_phone, has_whatsapp, governorate, address, open_orders, number)
		VALUES ($1, $2, $3, $4, $5, $6, $7, 1, $8)`,
		tid, o.CustomerName, phone, customers.NormalizePhone(o.CustomerAltPhone), o.CustomerHasWhatsApp == nil || *o.CustomerHasWhatsApp,
		o.CustomerGovernorate, orderAddress(o), number) // empty: the database gives one (assign_number)
	return err
}

// closeCustomerOrder takes one order off the customer's open orders (delivered, refused or cancelled).
func closeCustomerOrder(ctx context.Context, tx pgx.Tx, tid uuid.UUID, phone string) error {
	_, err := tx.Exec(ctx, `UPDATE customers SET open_orders = GREATEST(open_orders - 1, 0) WHERE tenant_id = $1 AND `+samePhone,
		tid, customers.NormalizePhone(phone))
	return err
}

func orderAddress(o FullOrder) string {
	parts := []string{}
	for _, p := range []string{o.CustomerArea, o.CustomerAddress} {
		if p = strings.TrimSpace(p); p != "" {
			parts = append(parts, p)
		}
	}
	return strings.Join(parts, "، ")
}
