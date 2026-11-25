package orders

import "fmt"

var ConfirmationLabels = map[string]string{
	"manual":           "بانتظار تأكيدك",
	"sending":          "جارٍ الإرسال عبر واتساب",
	"waiting_reply":    "بانتظار رد العميل على واتساب",
	"no_reply":         "لم يرد العميل",
	"change_requested": "العميل طلب تعديلًا",
	"declined":         "العميل طلب الإلغاء",
	"send_failed":      "تعذّر الإرسال عبر واتساب",
	"call_needed":      "يحتاج اتصالًا هاتفيًا",
	"confirmed":        "تم التأكيد",
}

var ConfirmationNeedsMerchant = map[string]bool{
	"manual": true, "no_reply": true, "change_requested": true, "declined": true, "send_failed": true, "call_needed": true,
}

var ActionDone = map[string]string{
	"confirm":           "تم تأكيد الطلب",
	"send_confirmation": "أُرسلت رسالة التأكيد عبر واتساب",
	"process":           "بدأ تجهيز الطلب",
	"ship":              "تم تسليم الطلب لشركة الشحن",
	"deliver":           "تم تسجيل توصيل الطلب",
	"cancel":            "تم إلغاء الطلب",
	"refuse":            "تم تسجيل رفض الاستلام",
	"return":            "تم تسجيل المرتجع",
	"exchange":          "تم تسجيل الاستبدال",
	"lost":              "تم تسجيل الشحنة المفقودة أو التالفة",
	"reopen":            "أُعيد فتح الطلب",
	"confirm_transfer":  "تم تأكيد التحويل",
	"remind_transfer":   "أُرسل تذكير التحويل للعميل",
	"switch_cod":        "أصبح الدفع عند الاستلام",
	"refund":            "تم رد المبلغ للعميل",
	"compensation":      "تم تسجيل تعويض شركة الشحن",
}

func IsShipped(o FullOrder) bool {
	switch o.DeliveryStatus {
	case "shipped", "delivered", "delivery_refused", "partial_return", "full_return", "exchanged", "lost":
		return true
	default:
		return false
	}
}

func IsFinalStatus(status string) bool {
	switch status {
	case "cancelled_before_ship", "delivery_refused", "full_return", "exchanged", "lost":
		return true
	default:
		return false
	}
}

func NeedsPin(action string) bool {
	return action == "reopen" || action == "refund"
}

type AvailableAction struct {
	ID      string `json:"id"`
	Blocked string `json:"blocked,omitempty"`
	NeedsPin bool  `json:"needsPin,omitempty"`
}

func AvailableActions(o FullOrder, refundDue float64, canWA bool) []AvailableAction {
	m := MoneySummary(o)
	waiting := ""
	if m.PrepaidMissing > 0 {
		waiting = fmt.Sprintf("لم يصل التحويل بعد (المطلوب %.0f ج.م)", m.PrepaidMissing)
	}
	var out []AvailableAction
	add := func(id, blocked string) {
		out = append(out, AvailableAction{ID: id, Blocked: blocked, NeedsPin: NeedsPin(id)})
	}

	switch o.DeliveryStatus {
	case "new":
		add("confirm", waiting)
		if canWA && m.PrepaidMissing == 0 && (o.Confirmation == nil || o.Confirmation.State != "waiting_reply") {
			add("send_confirmation", "")
		}
		add("cancel", "")
	case "confirmed":
		add("process", waiting)
		add("cancel", "")
	case "processing":
		add("ship", waiting)
		add("cancel", "")
	case "shipped":
		add("deliver", "")
		add("refuse", "")
		add("lost", "")
	case "delivered", "partial_return":
		add("return", "")
		add("exchange", "")
	}
	if IsFinalStatus(o.DeliveryStatus) {
		add("reopen", "")
	}

	if m.PrepaidMissing > 0 && o.Transfer != nil && o.DeliveryStatus != "cancelled_before_ship" {
		add("confirm_transfer", "")
	}
	if m.PrepaidMissing > 0 && o.Transfer != nil && (o.Transfer.State == "failed" || o.Transfer.State == "awaiting") && (o.CustomerHasWhatsApp == nil || *o.CustomerHasWhatsApp) {
		add("remind_transfer", "")
	}
	if m.PrepaidMissing > 0 && o.Transfer != nil && !IsShipped(o) && o.DeliveryStatus != "cancelled_before_ship" {
		add("switch_cod", "")
	}
	if refundDue > 0 {
		add("refund", "")
	}
	if o.DeliveryStatus == "lost" && o.Lost != nil && o.Lost.Bearer != "store" {
		add("compensation", "")
	}
	return out
}

func CheckAction(o FullOrder, action string, refundDue float64, canWA bool) string {
	for _, a := range AvailableActions(o, refundDue, canWA) {
		if a.ID == action {
			return a.Blocked
		}
	}
	return "هذا الإجراء غير متاح في حالة الطلب الحالية."
}

func NeedsActionReason(o FullOrder, refundDue float64) string {
	if o.PaymentStatus == "payment_issue" {
		return "فشل الدفع من المتجر"
	}
	if o.DeliveryStatus == "new" && MoneySummary(o).PrepaidMissing == 0 {
		c := "manual"
		if o.Confirmation != nil && o.Confirmation.State != "" {
			c = o.Confirmation.State
		}
		if ConfirmationNeedsMerchant[c] {
			return ConfirmationLabels[c]
		}
	}
	if refundDue > 0 {
		return "مبلغ مستحق للعميل"
	}
	if o.DeliveryStatus == "lost" && o.Lost != nil && o.Lost.Bearer != "store" && MoneySummary(o).Compensation == 0 {
		return "بانتظار تعويض الشحنة"
	}
	return ""
}
