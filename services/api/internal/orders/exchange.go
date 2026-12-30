package orders

import (
	"context"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/webhooks"
)

// Orders created from a return case, same as buildExchangeOrder and resendLostOrder in
// return-registration.ts.

// ReplacementItem is a piece sent to the customer in an exchange, at its own price.
type ReplacementItem struct {
	Name      string         `json:"name"`
	Variant   string         `json:"variant,omitempty"`
	Quantity  int            `json:"quantity"`
	UnitPrice money.Piasters `json:"unitPrice"`
}

// CreateExchangeOrder creates the replacement order: same customer, address and carrier as the
// original. The returned pieces' value is a credit on it, so the courier collects only the price
// difference, the customer's shipping share and any surcharge. It starts confirmed with its stock
// held when the stock allows; otherwise it waits for confirmation. The new order gets its link
// line; the original gets originalLine when given (empty when the caller writes it later).
func (s *Store) CreateExchangeOrder(ctx context.Context, tx pgx.Tx, tid uuid.UUID, originalID string, items []ReplacementItem,
	credit, customerShare, surcharge money.Piasters, note, originalLine, createdLine string, actor Actor) (FullOrder, error) {
	return s.createExchangeOrder(ctx, tx, tid, originalID, items, credit, customerShare, surcharge, nil, note, originalLine, createdLine, actor)
}

// createExchangeOrder is CreateExchangeOrder, or with again a lost shipment sent again: it keeps
// the total and the carried amount of again (its discount, shipping and fees were already agreed),
// so the customer is never charged the discount again and paid shipping is never dropped.
func (s *Store) createExchangeOrder(ctx context.Context, tx pgx.Tx, tid uuid.UUID, originalID string, items []ReplacementItem,
	credit, customerShare, surcharge money.Piasters, again *FullOrder, note, originalLine, createdLine string, actor Actor) (FullOrder, error) {
	original, err := loadOrder(ctx, tx, tid, originalID, true)
	if err != nil {
		return FullOrder{}, err
	}
	if len(items) == 0 || credit < 0 || customerShare < 0 || surcharge < 0 {
		return FullOrder{}, &StepError{Message: "بيانات طلب الاستبدال غير صحيحة."}
	}
	for _, it := range items {
		if strings.TrimSpace(it.Name) == "" || it.Quantity <= 0 || it.UnitPrice < 0 {
			return FullOrder{}, &StepError{Message: "بيانات قطع الاستبدال غير صحيحة."}
		}
	}
	orderItems := make([]OrderItem, len(items))
	names := make([]string, len(items))
	count := 0
	for i, it := range items {
		orderItems[i] = OrderItem{Name: it.Name, Variant: it.Variant, Quantity: it.Quantity, UnitPrice: it.UnitPrice}
		names[i] = it.Name
		count += it.Quantity
	}
	value, fits := ProductsTotalFits(orderItems)
	if !fits || count < 0 {
		return FullOrder{}, &StepError{Message: "بيانات قطع الاستبدال غير صحيحة."}
	}
	total := value + customerShare + surcharge
	var previousDue money.Piasters
	if again != nil {
		total, previousDue = again.Total, again.PreviousDue
	}
	if total < 0 {
		return FullOrder{}, &StepError{Message: "بيانات طلب الاستبدال غير صحيحة."}
	}
	usedCredit := min(credit, total)
	// With no credit the replacement is plain cash on delivery: a deposit plan with a zero
	// deposit offers no way to record one, so a critical customer could never be processed.
	plan := "deposit"
	if usedCredit == 0 {
		plan = "cod"
	}
	short, err := catalog.ShortagesInTx(ctx, tx, tid, stockItems(orderItems))
	if err != nil {
		return FullOrder{}, err
	}
	held := len(short) == 0
	o := FullOrder{
		Source: original.Source, Channel: original.Channel, SourceLabel: original.SourceLabel, SourceColor: original.SourceColor,
		CustomerName: original.CustomerName, CustomerPhone: original.CustomerPhone, CustomerAltPhone: original.CustomerAltPhone,
		CustomerCity: original.CustomerCity, CustomerGovernorate: original.CustomerGovernorate, CustomerArea: original.CustomerArea,
		CustomerAddress: original.CustomerAddress, CustomerHasWhatsApp: original.CustomerHasWhatsApp,
		DeliverySuccessRate: original.DeliverySuccessRate,
		CustomerTier:        original.CustomerTier, CustomerPlatformTier: original.CustomerPlatformTier,
		CustomerDeliveredOrders: original.CustomerDeliveredOrders, CustomerRefusedOrders: original.CustomerRefusedOrders,
		CustomerOpenOrders: original.CustomerOpenOrders,
		Items:              orderItems, ItemsCount: count, ItemsSummary: strings.Join(names, " + "),
		Total: total, Currency: money.Currency, PaymentMethod: "cod", PaymentChannel: "كاش",
		PaymentPlan: plan, DepositAmount: usedCredit, ShippingFee: customerShare, PreviousDue: previousDue,
		DeliveryStatus: "new", Confirmation: &ConfirmationCheck{State: "manual", Channel: "manual"},
		StockHeld: held, Carrier: original.Carrier, CarrierLabel: original.CarrierLabel, TrackingNumber: "-", Notes: note,
	}
	if held {
		if err := catalog.HoldInTx(ctx, tx, tid, stockItems(orderItems), catalog.StockRef{Reference: "استبدال للطلب " + original.OrderNumber, By: actor.Name}); err != nil {
			return FullOrder{}, err
		}
		o.DeliveryStatus, o.Confirmation.State = "confirmed", "confirmed"
		o.ConfirmedBy = "manual"
	}
	if usedCredit > 0 {
		o.Ledger = []MoneyEntry{{Kind: "credit", Amount: usedCredit, Note: "قيمة القطع المرتجعة من الطلب " + original.OrderNumber}}
	}
	if o.OrderNumber, err = nextOrderNumber(ctx, tx, tid); err != nil {
		return FullOrder{}, err
	}
	now := s.now()
	o.Date = now.In(s.loc).Format("2006/01/02 15:04")
	// The replacement has no id yet, so no return case can be open for it (audit A24).
	rc, err := s.ruleContext(ctx, tx, tid, nil)
	if err != nil {
		return FullOrder{}, err
	}
	// The customer's record as it stands now, and the replacement counts as an open order:
	// without it, delivering or cancelling the replacement closes another order's count.
	if err := fillCustomerRecord(ctx, tx, tid, &o); err != nil {
		return FullOrder{}, err
	}
	o, d := derive(o, rc)
	if o.ID, err = insertOrder(ctx, tx, tid, o, d); err != nil {
		return FullOrder{}, err
	}
	if err := replaceItems(ctx, tx, tid, o.ID, o.Items); err != nil {
		return FullOrder{}, err
	}
	if err := saveOrderCustomer(ctx, tx, tid, o, ""); err != nil {
		return FullOrder{}, err
	}
	if err := appendLedger(ctx, tx, tid, o.ID, o.Ledger, now); err != nil {
		return FullOrder{}, err
	}
	stockText := "، وحُجزت القطع البديلة"
	if !held {
		stockText = "، والمخزون لا يكفي فيحتاج تأكيدًا"
	}
	if originalLine != "" { // "%s" is the new order's number
		if err := s.AddOrderNote(ctx, tx, tid, original.ID, "exchange", fmt.Sprintf(originalLine, o.OrderNumber)); err != nil {
			return FullOrder{}, err
		}
	}
	if err := s.AddOrderNote(ctx, tx, tid, o.ID, "exchange", createdLine+stockText); err != nil {
		return FullOrder{}, err
	}
	if err := webhooks.EnqueueInTx(ctx, tx, tid, webhooks.OrderCreated, webhookOrder(o, d)); err != nil {
		return FullOrder{}, err
	}
	if err := announce(ctx, tx, tid, "order.created", o, d, createdLine+stockText); err != nil {
		return FullOrder{}, err
	}
	return o, nil
}

// ChargeCarrier takes a return or exchange trip from the carrier account like any shipment and
// returns the text for the activity log, and whether the account moved.
func (s *Store) ChargeCarrier(ctx context.Context, tx pgx.Tx, tid uuid.UUID, carrier string, cost money.Piasters) (string, bool, error) {
	return s.billing.Charge(ctx, tx, tid, carrier, cost)
}

// ResendLost sends a lost or damaged shipment again: a new order with the same pieces, linked to the
// original, with what the customer paid as credit. Same as resendLostOrder.
func (s *Store) ResendLost(ctx context.Context, tid uuid.UUID, orderID string, actor Actor) (OrderView, error) {
	var v OrderView
	err := db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		original, err := loadOrder(ctx, tx, tid, orderID, true)
		if err != nil {
			return err
		}
		if original.DeliveryStatus != "lost" {
			return &StepError{Message: "إعادة الإرسال تكون للشحنة المفقودة أو التالفة فقط."}
		}
		if original.Lost == nil {
			return &StepError{Message: "لا يوجد سجل فقدان لهذا الطلب."}
		}
		if original.Lost.ResendOrderID != "" {
			return &StepError{Message: "أُنشئ طلب إعادة الإرسال لهذه الشحنة من قبل."}
		}
		if original.Lost.Resolution == "refund" {
			return &StepError{Message: "اختير رد المبلغ للعميل لهذه الشحنة، فلا تُعاد إرسالها أيضًا."}
		}
		items := make([]ReplacementItem, len(original.Items))
		for i, it := range original.Items {
			items[i] = ReplacementItem{Name: it.Name, Variant: it.Variant, Quantity: it.Quantity, UnitPrice: it.UnitPrice}
		}
		paid := max(MoneySummary(original).Net, 0)
		// What the customer owed from an earlier return moves with the shipment, unless another
		// order took it since the loss: then it leaves this total.
		again, phone := original, customers.NormalizePhone(original.CustomerPhone)
		if original.PreviousDue > 0 {
			owed, err := owedFor(ctx, tx, tid, phone, original.OrderNumber)
			if err != nil {
				return err
			}
			again.PreviousDue, again.Total = owed, original.Total-original.PreviousDue+owed
		}
		created, err := s.createExchangeOrder(ctx, tx, tid, original.ID, items, paid, 0, 0, &again,
			"إعادة إرسال للطلب "+original.OrderNumber+" بعد فقد الشحنة",
			"أُنشئ طلب إعادة الإرسال %s ("+actor.Name+")", "إعادة إرسال للطلب "+original.OrderNumber, actor)
		if err != nil {
			return err
		}
		if original.PreviousDue > 0 {
			// The new order locked the customer: what was read above must still stand.
			if owed, err := owedFor(ctx, tx, tid, phone, original.OrderNumber); err != nil {
				return err
			} else if owed != again.PreviousDue {
				return &StepError{Message: "تغيّر المستحق على العميل أثناء إعادة الإرسال. حاول مرة أخرى."}
			}
			if err := freeCarriedCases(ctx, tx, tid, original); err != nil {
				return err
			}
			if err := markCarriedCases(ctx, tx, tid, phone, created.OrderNumber); err != nil {
				return err
			}
		}
		st, err := s.beginStep(ctx, tx, tid, original.ID, actor)
		if err != nil {
			return err
		}
		lost := *st.order.Lost
		lost.ResendOrderID = created.ID
		st.order.Lost = &lost
		if _, err := s.finishStep(st); err != nil {
			return err
		}
		saved, err := loadOrder(ctx, tx, tid, created.ID, false)
		if err != nil {
			return err
		}
		v = viewOf(saved, st.rules)
		return nil
	})
	return v, err
}
