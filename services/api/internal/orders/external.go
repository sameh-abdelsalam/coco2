package orders

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/platform/money"
)

// Steps other modules run on an order inside their own transaction (collections, returns), so the
// order's ledger, derived fields and activity log stay in step with their records.

// RecordRemittance writes the carrier's remittance for one order (called by the collections page
// for each order of a remittance), same as recordRemittance in engine.ts.
func (s *Store) RecordRemittance(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, amount, fee money.Piasters, reference string, actor Actor) error {
	st, err := s.beginStep(ctx, tx, tid, orderID, actor)
	if err != nil {
		return err
	}
	st.addMoney(MoneyEntry{Kind: "remittance", Amount: amount, Fee: fee, Reference: reference, By: actor.Name})
	st.log("money", fmt.Sprintf("ورّدت %s %s بعد خصم رسوم %s", st.order.CarrierLabel, (amount-fee).Format(), fee.Format()))
	_, err = s.finishStep(st)
	return err
}

// SetCarrierBilling plugs in shipping prices and carrier accounts (internal/integrations).
func (s *Store) SetCarrierBilling(b CarrierBilling) { s.billing = b }

// SetReturnCases plugs in the reader of the listed orders' open return cases (internal/returns).
func (s *Store) SetReturnCases(f func(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderIDs []string) ([]ReturnCaseMoney, error)) {
	s.returnCases = f
}

// ApplyReturnCase moves the order to the status a saved refusal, return or exchange case gives it,
// same as applyReturnCase in engine.ts. Stock does not move here: pieces go back on arrival.
// caseType is refusal | return | exchange; allPieces says a return covers every piece.
func (s *Store) ApplyReturnCase(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID, caseType string, allPieces bool, actor Actor) error {
	st, err := s.beginStep(ctx, tx, tid, orderID, actor)
	if err != nil {
		return err
	}
	status := "partial_return"
	switch {
	case caseType == "refusal":
		status = "delivery_refused"
		if err := recordCustomerOutcome(ctx, tx, tid, st.order.CustomerPhone, false); err != nil {
			return err
		}
		if err := dropPendingCollection(ctx, tx, tid, orderID); err != nil {
			return err
		}
	case caseType == "exchange":
		status = "exchanged"
	case allPieces:
		status = "full_return"
	}
	st.order.DeliveryStatus = status
	st.log("delivery", fmt.Sprintf("أصبح الطلب «%s»، والقطع تعود إلى المخزون عند وصولها", DeliveryStatusLabels[status]))
	_, err = s.finishStep(st)
	return err
}

// CancelReturnCase takes back what a deleted case did to its order, whose pieces never moved: the
// order returns to the status it had (others: another case still has some of its pieces), the
// customer's record and the carrier's account too.
func (s *Store) CancelReturnCase(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID, caseType string, others bool, trip money.Piasters, actor Actor) error {
	st, err := s.beginStep(ctx, tx, tid, orderID, actor)
	if err != nil {
		return err
	}
	o, phone := &st.order, customers.NormalizePhone(st.order.CustomerPhone)
	billed, err := s.billing.Charge(ctx, tx, tid, o.Carrier, -trip)
	if err != nil {
		return err
	}
	count := "returned_orders"
	switch {
	case caseType == "refusal":
		count = "refused_orders"
		if o.DeliveryStatus != "delivery_refused" {
			break // reopened since: only the record is corrected
		}
		if err := carryAgain(st); err != nil {
			return err
		}
		o.DeliveryStatus, o.StockHeld, o.RefusalDisputed = "shipped", true, false
		if _, err := tx.Exec(ctx, `UPDATE orders SET refusal_disputed = false WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, orderID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE customers SET open_orders = open_orders + 1 WHERE tenant_id = $1 AND `+samePhone, tid, phone); err != nil {
			return err
		}
		if _, err := openCollection(st, o.Carrier, o.CarrierLabel); err != nil {
			return err
		}
	case slices.Contains([]string{"partial_return", "full_return", "exchanged"}, o.DeliveryStatus):
		o.DeliveryStatus = "delivered"
		if others {
			o.DeliveryStatus = "partial_return"
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE customers SET `+count+` = GREATEST(`+count+` - 1, 0) WHERE tenant_id = $1 AND `+samePhone, tid, phone); err != nil {
		return err
	}
	text := "حُذفت الحالة المسجّلة على الطلب"
	if o.DeliveryStatus != st.before.DeliveryStatus {
		text += fmt.Sprintf("، فعاد الطلب «%s»", DeliveryStatusLabels[o.DeliveryStatus])
	}
	st.log("delivery", text+billed)
	_, err = s.finishStep(st)
	return err
}

// ReturnPiecesToStock puts a case's good pieces back in the stock when they arrive, same as
// returnPiecesToStock in engine.ts.
func (s *Store) ReturnPiecesToStock(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, good []OrderItem, text string, actor Actor) error {
	if len(good) > 0 && orderID != "" {
		// Returned pieces come back to the variant the order line was made for (audit A40).
		for i := range good {
			if good[i].VariantID != "" {
				continue
			}
			err := tx.QueryRow(ctx, `SELECT COALESCE(variant_id::text, '') FROM order_items WHERE tenant_id = $1 AND order_id = $2::uuid
				AND name = $3 AND variant = $4 LIMIT 1`, tid, orderID, good[i].Name, good[i].Variant).Scan(&good[i].VariantID)
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
		}
	}
	if len(good) > 0 {
		if err := catalog.ReleaseInTx(ctx, tx, tid, stockItems(good), catalog.StockRef{Reason: catalog.ReasonReturn, Reference: returnRef(ctx, tx, tid, orderID), By: actor.Name}); err != nil {
			return err
		}
	}
	if orderID == "" {
		return nil
	}
	st, err := s.beginStep(ctx, tx, tid, orderID, actor)
	if err != nil {
		return err
	}
	st.log("stock", text)
	_, err = s.finishStep(st)
	return err
}

// CollectCaseCharge records money the customer paid on a return case (their shipping share or a
// surcharge) on the order, same as collectCaseCharge in engine.ts.
func (s *Store) CollectCaseCharge(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, amount money.Piasters, channel, reference string, actor Actor) error {
	if amount <= 0 {
		return &StepError{Message: "لا يوجد مبلغ للتحصيل."}
	}
	st, err := s.beginStep(ctx, tx, tid, orderID, actor)
	if err != nil {
		return err
	}
	reference = strings.TrimSpace(reference)
	st.addMoney(MoneyEntry{Kind: "charge", Amount: amount, Channel: channel, Reference: reference, By: actor.Name})
	text := fmt.Sprintf("حُصّل %s من العميل على المرتجع عبر %s", amount.Format(), channel)
	if reference != "" {
		text += "، رقم العملية " + reference
	}
	st.log("money", text)
	_, err = s.finishStep(st)
	return err
}

// AddOrderNote writes one activity line on an order (for example the link between an exchange and
// its replacement order, in both orders' logs).
func (s *Store) AddOrderNote(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID, kind, text string) error {
	return appendHistory(ctx, tx, tid, orderID, []OrderEvent{{Kind: kind, Text: text}}, s.now())
}

// returnRef is the order number the returned pieces belong to, for the stock log.
func returnRef(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string) string {
	var n string
	_ = tx.QueryRow(ctx, `SELECT order_number FROM orders WHERE tenant_id = $1 AND id = coco_uuid($2)`, tid, orderID).Scan(&n)
	return n
}
