package orders

import (
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

type Actor struct {
	Name       string
	ApprovedBy string
	Reason     string
}

func NewMoneyEntry(kind string, amount float64, channel, ref, by, note string, fee float64) MoneyEntry {
	return MoneyEntry{
		ID:        "mn_" + uuid.NewString()[:8],
		At:        time.Now().UTC().Format(time.RFC3339),
		Kind:      kind,
		Amount:    amount,
		Fee:       fee,
		Channel:   channel,
		Reference: ref,
		By:        by,
		Note:      note,
	}
}

func appendHistory(o *FullOrder, kind, text string, actor Actor) {
	line := text
	if actor.Reason != "" {
		line += " - السبب: " + actor.Reason
	}
	if actor.Name != "" {
		line += fmt.Sprintf(" (%s)", actor.Name)
	}
	now := time.Now().UTC().Format(time.RFC3339)
	o.History = append(o.History, OrderEvent{At: now, Kind: kind, Text: line})
	if actor.ApprovedBy != "" {
		o.History = append(o.History, OrderEvent{
			At:   now,
			Kind: "approval",
			Text: fmt.Sprintf("وافق %s على الإجراء بالرقم السري", actor.ApprovedBy),
		})
	}
}

func ConfirmOrder(o *FullOrder, allowShortage bool, channel string, actor Actor, hasShortage bool) string {
	if msg := CheckAction(*o, "confirm", 0, false); msg != "" {
		return msg
	}
	if hasShortage && !allowShortage {
		return "المخزون لا يكفي."
	}
	if channel == "" {
		if o.Confirmation != nil && o.Confirmation.Channel != "" && o.Confirmation.Channel != "whatsapp" {
			channel = o.Confirmation.Channel
		} else {
			channel = "manual"
		}
	}
	confirmedBy := "manual"
	if channel == "whatsapp" || channel == "trusted" {
		confirmedBy = "auto"
	}
	o.DeliveryStatus = "confirmed"
	o.ConfirmedBy = confirmedBy
	o.StockHeld = !hasShortage
	o.Confirmation = &ConfirmationCheck{Channel: channel, State: "confirmed"}
	msg := "تم تأكيد الطلب وحجز القطع من المخزون"
	if hasShortage {
		msg = "تم تأكيد الطلب بدون حجز المخزون لعدم توفره"
	}
	appendHistory(o, "delivery", msg, actor)
	*o = WithDerived(*o)
	return ""
}

func StartProcessing(o *FullOrder, actor Actor) string {
	if msg := CheckAction(*o, "process", 0, false); msg != "" {
		return msg
	}
	o.DeliveryStatus = "processing"
	o.StockHeld = true
	appendHistory(o, "delivery", "بدأ تجهيز الطلب", actor)
	*o = WithDerived(*o)
	return ""
}

func HandToCourier(o *FullOrder, carrier, carrierLabel, tracking string, actor Actor) string {
	if msg := CheckAction(*o, "ship", 0, false); msg != "" {
		return msg
	}
	if strings.TrimSpace(carrier) == "" {
		return "اختر شركة الشحن أو المندوب."
	}
	due := MoneySummary(*o).DueOnDelivery
	o.DeliveryStatus = "shipped"
	o.Carrier = carrier
	o.CarrierLabel = carrierLabel
	if strings.TrimSpace(tracking) != "" {
		o.TrackingNumber = strings.TrimSpace(tracking)
	}
	dueText := "، ولا يوجد مبلغ للتحصيل"
	if due > 0 {
		dueText = fmt.Sprintf("، والمطلوب تحصيله %.0f ج.م", due)
	}
	appendHistory(o, "delivery", fmt.Sprintf("سُلّم الطلب إلى %s%s", carrierLabel, dueText), actor)
	*o = WithDerived(*o)
	return ""
}

func MarkDelivered(o *FullOrder, collected float64, shortReason string, actor Actor) string {
	if msg := CheckAction(*o, "deliver", 0, false); msg != "" {
		return msg
	}
	due := MoneySummary(*o).DueOnDelivery
	if collected < 0 || collected > due {
		return fmt.Sprintf("المبلغ المحصّل يكون بين صفر و%.0f ج.م.", due)
	}
	if collected < due && strings.TrimSpace(shortReason) == "" {
		return "اكتب سبب تحصيل مبلغ أقل من المطلوب."
	}
	if collected > 0 {
		o.Ledger = append(o.Ledger, NewMoneyEntry("cod_collected", collected, o.CarrierLabel, "", actor.Name, shortReason, 0))
	}
	if collected < due {
		o.Total = o.Total - (due - collected)
	}
	o.DeliveryStatus = "delivered"
	note := ""
	if collected > 0 {
		note += fmt.Sprintf(" وحصّل المندوب %.0f ج.م", collected)
	}
	if collected < due {
		note += fmt.Sprintf(" (أقل من المطلوب: %s)", shortReason)
	}
	appendHistory(o, "delivery", "تم التوصيل"+note, actor)
	*o = WithDerived(*o)
	return ""
}

func CancelOrder(o *FullOrder, reason, by string, actor Actor) string {
	if msg := CheckAction(*o, "cancel", 0, false); msg != "" {
		return msg
	}
	if strings.TrimSpace(reason) == "" {
		return "اختر سبب الإلغاء."
	}
	if by == "" {
		by = "manual"
	}
	wasHeld := o.StockHeld
	o.DeliveryStatus = "cancelled_before_ship"
	o.CancelledBy = by
	o.StockHeld = false
	if o.Transfer != nil && o.Transfer.State != "matched" {
		o.Transfer = nil
	}
	owed := MoneySummary(*o).Net
	msg := "أُلغي الطلب قبل الشحن: " + reason
	if wasHeld {
		msg += "، وأُعيدت القطع إلى المخزون"
	}
	if owed > 0 {
		msg += fmt.Sprintf(". مستحق للعميل %.0f ج.م", owed)
	}
	appendHistory(o, "delivery", msg, actor)
	*o = WithDerived(*o)
	return ""
}

func ReopenOrder(o *FullOrder, actor Actor) string {
	if msg := CheckAction(*o, "reopen", 0, false); msg != "" {
		return msg
	}
	if strings.TrimSpace(actor.Reason) == "" {
		return "اكتب سبب إعادة فتح الطلب."
	}
	o.DeliveryStatus = "new"
	o.ConfirmedBy = ""
	o.CancelledBy = ""
	appendHistory(o, "delivery", "أُعيد فتح الطلب", actor)
	*o = WithDerived(*o)
	return ""
}

func ConfirmTransfer(o *FullOrder, amount float64, reference string, actor Actor) string {
	if msg := CheckAction(*o, "confirm_transfer", 0, false); msg != "" {
		return msg
	}
	ref := strings.TrimSpace(reference)
	if ref == "" {
		return "اكتب رقم العملية."
	}
	if amount <= 0 {
		return "اكتب المبلغ الذي وصل."
	}
	missing := MoneySummary(*o).PrepaidMissing
	if amount > missing {
		return fmt.Sprintf("المبلغ أكبر من المطلوب (%.0f ج.م).", missing)
	}
	for _, e := range o.Ledger {
		if e.Reference == ref {
			return "رقم العملية هذا مسجّل من قبل."
		}
	}
	channel := ""
	if o.Transfer != nil {
		channel = o.Transfer.Channel
	}
	o.Ledger = append(o.Ledger, NewMoneyEntry("transfer", amount, channel, ref, actor.Name, "", 0))
	if o.Transfer != nil {
		o.Transfer.Reference = ref
		if amount >= missing {
			o.Transfer.State = "matched"
		}
	}
	appendHistory(o, "money", fmt.Sprintf("تأكيد تحويل %.0f ج.م يدويًا، رقم العملية %s", amount, ref), actor)
	*o = WithDerived(*o)
	return ""
}

func SwitchToCod(o *FullOrder, actor Actor) string {
	if msg := CheckAction(*o, "switch_cod", 0, false); msg != "" {
		return msg
	}
	transferred := MoneySummary(*o).Transferred
	o.PaymentPlan = "cod"
	o.PaymentMethod = "cod"
	o.PaymentChannel = "cash"
	o.DepositAmount = 0
	o.Transfer = nil
	msg := "حُوِّل الطلب إلى الدفع عند الاستلام"
	if transferred > 0 {
		msg += fmt.Sprintf("، والمتبقي عند الاستلام %.0f ج.م", o.Total-transferred)
	}
	appendHistory(o, "payment", msg, actor)
	*o = WithDerived(*o)
	return ""
}

func RefundCustomer(o *FullOrder, amount, refundDue float64, channel, reference string, fee float64, actor Actor) string {
	if msg := CheckAction(*o, "refund", refundDue, false); msg != "" {
		return msg
	}
	if amount <= 0 {
		return "لا يوجد مبلغ مستحق للرد."
	}
	o.Ledger = append(o.Ledger, NewMoneyEntry("refund", amount, channel, strings.TrimSpace(reference), actor.Name, "", fee))
	appendHistory(o, "money", fmt.Sprintf("تم رد %.0f ج.م للعميل عبر %s", amount, channel), actor)
	*o = WithDerived(*o)
	return ""
}
