package orders

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/customers"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/msglinks"
	"coco/services/api/internal/platform/money"
)

// Delivery steps, same as the delivery section of engine.ts.

// stepConfirm: new -> confirmed. Holds the stock, unless the merchant confirms knowingly without it.
func stepConfirm(s *step, in ActionInput) error {
	o := &s.order
	short, err := catalog.ShortagesInTx(s.ctx, s.tx, s.tid, stockItems(o.Items))
	if err != nil {
		return err
	}
	if len(short) > 0 && !in.AllowShortage {
		return refuse("المخزون لا يكفي: %s", strings.Join(short, "، "))
	}
	if len(short) == 0 {
		if err := catalog.HoldInTx(s.ctx, s.tx, s.tid, stockItems(o.Items), catalog.StockRef{Reference: o.OrderNumber, By: s.actor.Name}); err != nil {
			return err
		}
	}
	channel := in.Channel
	// Only the system confirms by WhatsApp, trust or payment: a member sending that channel
	// from the dashboard must not write an automatic confirmation into the order's history.
	if s.actor.Member && channel != "" && channel != "manual" && channel != "phone" {
		channel = "manual"
	}
	if channel == "" {
		channel = "manual"
		if o.Confirmation != nil && o.Confirmation.Channel != "" && o.Confirmation.Channel != "whatsapp" {
			channel = o.Confirmation.Channel
		}
	}
	// A WhatsApp reply, a trusted customer or the money paid in advance is an automatic
	// confirmation; anything else is a dashboard user.
	o.ConfirmedBy = "manual"
	if channel == "whatsapp" || channel == "trusted" || channel == "transfer" {
		o.ConfirmedBy = "auto"
	}
	o.DeliveryStatus = "confirmed"
	o.StockHeld = len(short) == 0
	conf := ConfirmationCheck{}
	if o.Confirmation != nil {
		conf = *o.Confirmation
	}
	conf.Channel, conf.State = channel, "confirmed"
	o.Confirmation = &conf
	if len(short) > 0 {
		s.log("delivery", "تم تأكيد الطلب بدون حجز المخزون لعدم توفره")
	} else {
		s.log("delivery", "تم تأكيد الطلب وحجز القطع من المخزون")
	}
	return nil
}

func stepProcess(s *step, _ ActionInput) error {
	o := &s.order
	// A critical customer (خطر جدًا) pays a deposit before the order is prepared.
	if o.CustomerTier == customers.TierCritical && MoneySummary(*o).Transferred <= 0 {
		return refuse("لا يمكن التجهيز قبل تسجيل عربون: تقييم العميل «خطر جدًا» ويلزم دفع جزء من المبلغ قبل الشحن.")
	}
	if !o.StockHeld {
		short, err := catalog.ShortagesInTx(s.ctx, s.tx, s.tid, stockItems(o.Items))
		if err != nil {
			return err
		}
		if len(short) > 0 {
			return refuse("لا يمكن التجهيز، المخزون لا يكفي: %s", strings.Join(short, "، "))
		}
		if err := catalog.HoldInTx(s.ctx, s.tx, s.tid, stockItems(o.Items), catalog.StockRef{Reference: o.OrderNumber, By: s.actor.Name}); err != nil {
			return err
		}
	}
	o.DeliveryStatus, o.StockHeld = "processing", true
	s.log("delivery", "بدأ تجهيز الطلب")
	return nil
}

// stepShip: processing -> shipped, with the carrier, the tracking number and the cash line to collect.
func stepShip(s *step, in ActionInput) error {
	o := &s.order
	if in.Carrier == "" {
		return refuse("اختر شركة الشحن أو المندوب.")
	}
	due := MoneySummary(*o).DueOnDelivery
	fee, err := openCollection(s, in.Carrier, in.CarrierLabel)
	if err != nil {
		return err
	}
	shipmentCost := fee.Shipping + fee.Pickup
	billingText, _, err := s.billing.Charge(s.ctx, s.tx, s.tid, in.Carrier, shipmentCost)
	if err != nil {
		return err
	}
	// Kept for the profit report (migration 0057); an address without a price stays unknown, not zero.
	var keptCost *money.Piasters
	if !fee.Unpriced {
		keptCost = &shipmentCost
	}
	if _, err := s.tx.Exec(s.ctx, `UPDATE orders SET shipping_cost_piasters = $3, shipping_billing = $4 WHERE tenant_id = $1 AND id = coco_uuid($2)`,
		s.tid, o.ID, keptCost, fee.Billing); err != nil {
		return err
	}
	o.ShippingCost = keptCost
	o.DeliveryStatus, o.Carrier, o.CarrierLabel = "shipped", in.Carrier, in.CarrierLabel
	if t := strings.TrimSpace(in.TrackingNumber); t != "" {
		o.TrackingNumber = t
	}
	text := "سُلّم الطلب إلى " + in.CarrierLabel
	if due > 0 {
		text += "، والمطلوب تحصيله " + due.Format()
	} else {
		text += "، ولا يوجد مبلغ للتحصيل"
	}
	if fee.Unpriced {
		// Said on the order instead of a silent zero cost (2026-12-02 review).
		billingText += ". لا يوجد سعر شحن لهذا العنوان عند " + in.CarrierLabel + "، فلم تُحسب تكلفة الشحنة"
	}
	s.log("delivery", text+billingText)
	tracking := o.TrackingNumber
	if tracking == "" || tracking == "-" { // "-" is stored for no number yet
		tracking = "يصلك من شركة الشحن"
	}
	return s.waQueue("shipped", "order_shipped", map[string]string{
		"carrier": in.CarrierLabel, "tracking": tracking, "rest": restText(due),
	}, msglinks.Track, o.OrderNumber)
}

// openCollection writes the cash line the carrier must collect at the door (none when nothing is
// due) and returns the carrier's prices for this shipment.
func openCollection(s *step, carrier, label string) (CarrierQuote, error) {
	o := &s.order
	due := MoneySummary(*o).DueOnDelivery
	gov := o.CustomerGovernorate
	if gov == "" {
		gov = o.CustomerCity
	}
	fee, err := s.billing.Quote(s.ctx, s.tx, s.tid, carrier, gov, o.CustomerArea, due)
	if err != nil {
		return fee, err
	}
	if err := dropPendingCollection(s.ctx, s.tx, s.tid, o.ID); err != nil || due <= 0 {
		return fee, err
	}
	// A company paid from its collections keeps its shipping and fees from the cash; otherwise only the collection fee.
	expectedFees := fee.Collection
	if fee.Billing == "deduct" {
		expectedFees += fee.Shipping + fee.Pickup
	}
	holderType := "company"
	if strings.HasPrefix(carrier, "courier:") {
		holderType = "courier"
	}
	return fee, addCollection(s.ctx, s.tx, s.tid, *o, label, holderType, due, expectedFees)
}

// stepDeliver records what the courier collected (less than due only with a reason).
func stepDeliver(s *step, in ActionInput) error {
	o := &s.order
	due := MoneySummary(*o).DueOnDelivery
	collected := due
	if in.Collected != nil {
		collected = money.FromEGP(*in.Collected)
	}
	if collected < 0 || collected > due {
		return refuse("المبلغ المحصّل يكون بين صفر و%s.", due.Format())
	}
	reason := strings.TrimSpace(in.ShortReason)
	if collected < due && reason == "" {
		return refuse("اكتب سبب تحصيل مبلغ أقل من المطلوب.")
	}
	if collected > 0 {
		s.addMoney(MoneyEntry{Kind: "cod_collected", Amount: collected, Channel: o.CarrierLabel, By: s.actor.Name, Note: reason})
	}
	if err := settleCollection(s.ctx, s.tx, s.tid, o.ID, collected, s.today()); err != nil {
		return err
	}
	if err := recordCustomerOutcome(s.ctx, s.tx, s.tid, o.CustomerPhone, true); err != nil {
		return err
	}
	// A lower amount is agreed with the customer, so it lowers the order total too.
	if collected < due {
		o.Total -= due - collected
		if o.Pricing != nil {
			pricing := *o.Pricing
			pricing.Total = o.Total
			o.Pricing = &pricing
		}
	}
	o.DeliveryStatus = "delivered"
	text := "تم التوصيل"
	if collected > 0 {
		text += " وحصّل المندوب " + collected.Format()
	}
	if collected < due {
		text += fmt.Sprintf(" (أقل من المطلوب: %s)", reason)
	}
	s.log("delivery", text)
	return s.waQueue("delivered", "order_delivered", nil, msglinks.Store, "")
}

// stepCancel cancels before shipping. By is "auto" when the system does it.
func stepCancel(s *step, in ActionInput) error {
	o := &s.order
	reason := strings.TrimSpace(in.Reason)
	if reason == "" {
		return refuse("اختر سبب الإلغاء.")
	}
	// A code with a limited number of uses is free again for another customer. First, as a new order locks the
	// code before the customer: the other way round, the two could block each other.
	if err := discounts.CountUseInTx(s.ctx, s.tx, s.tid, o.DiscountCode, -1); err != nil {
		return err
	}
	held := o.StockHeld
	if held {
		if err := catalog.ReleaseInTx(s.ctx, s.tx, s.tid, stockItems(o.Items), catalog.StockRef{Reference: o.OrderNumber, By: s.actor.Name}); err != nil {
			return err
		}
	}
	if err := dropPendingCollection(s.ctx, s.tx, s.tid, o.ID); err != nil {
		return err
	}
	owed := MoneySummary(*o).Net
	if err := closeCustomerOrder(s.ctx, s.tx, s.tid, o.CustomerPhone); err != nil {
		return err
	}
	o.DeliveryStatus, o.StockHeld = "cancelled_before_ship", false
	o.CancelledBy = "manual"
	if in.By == "auto" && !s.actor.Member { // only the system cancels automatically
		o.CancelledBy = "auto"
	}
	if o.Transfer != nil && o.Transfer.State != "matched" {
		o.Transfer = nil
	}
	text := "أُلغي الطلب قبل الشحن: " + reason
	if held {
		text += "، وأُعيدت القطع إلى المخزون"
	}
	if owed > 0 {
		text += ". مستحق للعميل " + owed.Format()
	}
	s.log("delivery", text)
	return nil
}

var bearerText = map[string]string{
	"carrier": "على شركة الشحن (مطالبة بالتعويض)",
	"store":   "على المتجر (خسارة)",
	"split":   "مقسومة بين المتجر وشركة الشحن",
}

// stepLost records a lost or damaged shipment. The pieces go to the damaged goods page: written
// off when the store bears the loss, waiting for compensation when the carrier does.
func stepLost(s *step, in ActionInput) error {
	o := &s.order
	if in.Kind != "lost" && in.Kind != "damaged" {
		return refuse("اختر هل الشحنة مفقودة أم تالفة.")
	}
	if _, ok := bearerText[in.Bearer]; !ok {
		return refuse("اختر من يتحمل الخسارة.")
	}
	if in.Resolution != "" && in.Resolution != "resend" && in.Resolution != "refund" {
		return refuse("اختر: إعادة إرسال الشحنة أم رد المبلغ للعميل.")
	}
	if MoneySummary(*o).Net > 0 && in.Resolution == "" {
		// Paid money with no decision is trapped: no refund is due and nothing tells the
		// merchant the customer is waiting.
		return refuse("العميل دفع مبلغًا: اختر إعادة إرسال الشحنة أم رد المبلغ له.")
	}
	var carrierAmount *money.Piasters
	if in.Bearer == "split" {
		if in.CarrierAmount == nil || *in.CarrierAmount <= 0 {
			return refuse("اكتب ما تدفعه شركة الشحن من الخسارة.")
		}
		p := money.FromEGP(*in.CarrierAmount)
		carrierAmount = &p
	}
	var goodsCost money.Piasters
	for _, it := range o.Items {
		cost, err := catalog.UnitCostInTx(s.ctx, s.tx, s.tid, it.Name, it.Variant)
		if err != nil {
			return err
		}
		goodsCost += cost * money.Piasters(it.Quantity)
	}
	if in.ShippingCost < 0 {
		return refuse("تكلفة الشحن لا تكون بالسالب.")
	}
	if loss := goodsCost + money.FromEGP(in.ShippingCost); carrierAmount != nil && loss > 0 && *carrierAmount >= loss { // no cost prices: nothing to bound by
		return refuse("اكتب مبلغًا بين صفر و%s.", loss.Format())
	}
	if err := dropPendingCollection(s.ctx, s.tx, s.tid, o.ID); err != nil {
		return err
	}
	verb, word := "تلفت", "تالفة"
	if in.Kind == "lost" {
		verb, word = "فُقدت", "مفقودة"
	}
	note := strings.TrimSpace(in.Note)
	reason := fmt.Sprintf("%s لدى %s", verb, o.CarrierLabel)
	if note != "" {
		reason += ": " + note
	}
	status := "pending"
	if in.Bearer == "store" {
		status = "written_off"
	}
	if err := addLostPieces(s.ctx, s.tx, s.tid, *o, reason, status, s.today()); err != nil {
		return err
	}
	shippingCost := money.FromEGP(in.ShippingCost)
	o.Lost = &LostRecord{Kind: in.Kind, Bearer: in.Bearer, CarrierAmount: carrierAmount, GoodsCost: goodsCost,
		ShippingCost: shippingCost, Resolution: in.Resolution}
	o.DeliveryStatus = "lost"
	if err := closeCustomerOrder(s.ctx, s.tx, s.tid, o.CustomerPhone); err != nil {
		return err
	}
	text := fmt.Sprintf("سُجّلت الشحنة %s لدى %s، الخسارة %s %s", word, o.CarrierLabel, (goodsCost + shippingCost).Format(), bearerText[in.Bearer])
	if carrierAmount != nil {
		text += fmt.Sprintf(" (الشركة %s)", carrierAmount.Format())
	}
	switch in.Resolution {
	case "resend":
		text += "، ويُعاد إرسال الطلب للعميل"
	case "refund":
		text += "، ويُرد المبلغ للعميل"
	}
	if note != "" {
		text += ": " + note
	}
	s.log("delivery", text)
	return nil
}

// stepReopen sends a closed order back to "new" and starts its confirmation over like a new order's:
// the old answer and send time are dropped (or the reply time would already be over and the sweep
// would cancel it again), then the WhatsApp message goes out when auto send is on. Stock is not
// touched until it is confirmed again. Same as reopenOrder in engine.ts.
func stepReopen(s *step, in ActionInput) error {
	if s.actor.Reason == "" {
		s.actor.Reason = strings.TrimSpace(in.Reason)
	}
	if s.actor.Reason == "" {
		return refuse("اكتب سبب إعادة فتح الطلب.")
	}
	s.order.DeliveryStatus, s.order.ConfirmedBy, s.order.CancelledBy = "new", "", ""
	s.order.Confirmation = nil
	s.order.TrackingNumber = "-"                            // the old shipment is over, the next one has its own number
	if s.before.DeliveryStatus == "cancelled_before_ship" { // the cancel gave the code's use back
		if err := discounts.CountUseInTx(s.ctx, s.tx, s.tid, s.order.DiscountCode, 1); err != nil {
			return err
		}
	}
	if err := carryAgain(s); err != nil {
		return err
	}
	// Money that was refunded is owed again: the old matched transfer must not let the reopened
	// order confirm and ship for free, so it waits for a new transfer with a new waiting time.
	if missing := MoneySummary(s.order).PrepaidMissing; missing > 0 {
		if t := s.order.Transfer; t != nil {
			minutes := t.TimeoutMinutes
			if minutes <= 0 || minutes > MaxTransferMinutes {
				minutes = DefaultPrepay().TimeoutMinutes
			}
			next := *t
			next.State, next.Reference, next.FailReason, next.RemindedAt = "awaiting", "", "", ""
			next.StartedAt = s.now.UTC().Format(time.RFC3339)
			next.Deadline = s.now.Add(time.Duration(minutes) * time.Minute).UTC().Format(time.RFC3339)
			next.TimeoutMinutes = minutes
			s.order.Transfer = &next
		} else if PaymentPlanOf(s.order) != "cod" {
			// Cancelled before the transfer arrived, the transfer record was dropped with the
			// cancellation; without a new one the reopened order could never be paid: confirm
			// waits for the transfer, and confirm-by-hand, remind and switch-to-cash all need
			// the record. Open it again on the method the order names, with that method's rules.
			channel := ""
			err := s.tx.QueryRow(s.ctx, `SELECT id FROM integrations WHERE tenant_id = $1 AND kind = 'payment' AND name = $2 LIMIT 1`,
				s.tid, s.order.PaymentChannel).Scan(&channel)
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			prepay, err := LoadPrepay(s.ctx, s.tx, s.tid, channel)
			if err != nil {
				return err
			}
			s.order.Transfer = startTransfer(prepay, s.now, channel, missing)
		}
	}
	s.reopenReview()
	s.log("delivery", "أُعيد فتح الطلب")
	if err := saveOrderCustomer(s.ctx, s.tx, s.tid, s.order, ""); err != nil {
		return err
	}
	if err := startConfirmation(s); err != nil {
		return err
	}
	return sendPaymentLink(s)
}
