package orders

// Labels of the stored delivery statuses (activity log and engine messages), same as
// DELIVERY_STATUS_LABELS in the dashboard's order-statuses.ts.
var DeliveryStatusLabels = map[string]string{
	"new":                   "جديد",
	"confirmed":             "تم التأكيد",
	"processing":            "قيد التجهيز",
	"shipped":               "تم الشحن",
	"delivered":             "تم التوصيل",
	"cancelled_before_ship": "ملغي قبل الشحن",
	"delivery_refused":      "تم الرفض",
	"partial_return":        "مرتجع جزئي",
	"full_return":           "مرتجع كامل",
	"exchanged":             "تم الاستبدال",
	"lost":                  "شحنة مفقودة أو تالفة",
}

// Labels of the shown statuses, same as STATUS_VIEW_LABELS in order-statuses.ts.
var StatusViewLabels = map[string]string{
	"new":                   "جديد",
	"awaiting_confirmation": "قيد التأكيد التلقائي",
	"confirmation_failed":   "فشل التأكيد التلقائي",
	"payment_failed":        "فشل الدفع الإلكتروني من المتجر",
	"confirmed_manual":      "تم التأكيد يدويًا",
	"confirmed_auto":        "تم التأكيد تلقائيًا",
	"cancelled_manual":      "إلغاء يدوي قبل الشحن",
	"cancelled_auto":        "إلغاء تلقائي قبل الشحن",
	"processing":            "قيد التجهيز",
	"shipped":               "تم الشحن",
	"delivered":             "تم التوصيل",
	"delivery_refused":      "تم الرفض",
	"full_return":           "مرتجع كامل",
	"partial_return":        "مرتجع جزئي",
	"exchanged":             "تم الاستبدال",
	"lost":                  "شحنة مفقودة أو تالفة",
}

// OrderStatusView is the status shown for an order, same as orderStatusView in order-statuses.ts:
// confirmed and cancelled split by who did it; a new order whose transfer failed or whose
// WhatsApp confirmation got no reply shows its own failure status, and one whose message went out
// and waits for the customer's answer shows "قيد التأكيد التلقائي".
func OrderStatusView(o FullOrder) string {
	switch o.DeliveryStatus {
	case "new":
		if o.Transfer != nil && o.Transfer.State == "failed" {
			return "payment_failed"
		}
		if o.Confirmation != nil && o.Confirmation.State == "no_reply" {
			return "confirmation_failed"
		}
		if o.Confirmation != nil && o.Confirmation.State == "waiting_reply" {
			return "awaiting_confirmation"
		}
		return "new"
	case "confirmed":
		if o.ConfirmedBy == "auto" {
			return "confirmed_auto"
		}
		return "confirmed_manual"
	case "cancelled_before_ship":
		if o.CancelledBy == "auto" {
			return "cancelled_auto"
		}
		return "cancelled_manual"
	default:
		return o.DeliveryStatus
	}
}

// WithDerived fills the fields that are never stored (shown status and label, payment status and
// label, amount paid in advance), same as withDerived in derive.ts.
func WithDerived(o FullOrder) FullOrder {
	ps := DerivePaymentStatus(o)
	sv := OrderStatusView(o)
	o.StatusView = sv
	o.DeliveryStatusLabel = StatusViewLabels[sv]
	o.PaymentStatus = ps
	o.PaymentStatusLabel = PaymentStatusLabels[ps]
	o.PaidAmount = MoneySummary(o).Transferred
	return o
}
