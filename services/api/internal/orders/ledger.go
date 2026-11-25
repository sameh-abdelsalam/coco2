package orders

import "math"

var PaymentStatusLabels = map[string]string{
	"unpaid":                "الدفع عند الاستلام",
	"awaiting_transfer":     "في انتظار التحويل من المتجر",
	"awaiting_confirmation": "جارٍ التحقق من تحويل المتجر",
	"partially_paid":        "مدفوع جزئيًا",
	"paid":                  "مدفوع بالكامل",
	"collected_by_courier":  "تم التحصيل عبر المندوب",
	"payment_issue":         "فشل الدفع من المتجر",
	"refunded":              "تم استرداد المبلغ للعميل",
}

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

var StatusViewLabels = map[string]string{
	"new":                 "جديد",
	"confirmation_failed": "فشل التأكيد التلقائي",
	"payment_failed":      "فشل الدفع الإلكتروني من المتجر",
	"confirmed_manual":    "تم التأكيد يدويًا",
	"confirmed_auto":      "تم التأكيد تلقائيًا",
	"cancelled_manual":    "إلغاء يدوي قبل الشحن",
	"cancelled_auto":      "إلغاء تلقائي قبل الشحن",
	"processing":          "قيد التجهيز",
	"shipped":             "تم الشحن",
	"delivered":           "تم التوصيل",
	"delivery_refused":    "تم الرفض",
	"full_return":         "مرتجع كامل",
	"partial_return":      "مرتجع جزئي",
	"exchanged":           "تم الاستبدال",
	"lost":                "شحنة مفقودة أو تالفة",
}

func MoneySummary(o FullOrder) MoneySummaryResult {
	var transferred, collected, refunded, remittedGross, remittanceFees, compensation, charges float64
	for _, e := range o.Ledger {
		switch e.Kind {
		case "transfer", "credit":
			transferred += e.Amount
		case "cod_collected":
			collected += e.Amount
		case "refund":
			refunded += e.Amount
		case "remittance":
			remittedGross += e.Amount
			remittanceFees += e.Fee
		case "compensation":
			compensation += e.Amount
		case "charge":
			charges += e.Amount
		}
	}

	plan := o.PaymentPlan
	if plan == "" {
		if o.PaymentMethod == "online" {
			plan = "wallet"
		} else {
			plan = "cod"
		}
	}

	var prepaidRequired float64
	switch plan {
	case "wallet":
		prepaidRequired = o.Total
	case "deposit":
		prepaidRequired = math.Min(o.DepositAmount, o.Total)
	}

	received := transferred + collected
	return MoneySummaryResult{
		Plan:            plan,
		Transferred:     transferred,
		Collected:       collected,
		Refunded:        refunded,
		Net:             received - refunded,
		PrepaidRequired: prepaidRequired,
		PrepaidMissing:  math.Max(prepaidRequired-transferred, 0),
		DueOnDelivery:   math.Max(o.Total-transferred-collected, 0),
		HeldByCarrier:   math.Max(collected-remittedGross, 0),
		RemittedNet:     remittedGross - remittanceFees,
		RemittanceFees:  remittanceFees,
		Compensation:    compensation,
		Charges:         charges,
	}
}

func DerivePaymentStatus(o FullOrder) string {
	m := MoneySummary(o)
	if m.Refunded > 0 {
		return "refunded"
	}
	if m.PrepaidMissing > 0 && o.Transfer != nil {
		switch o.Transfer.State {
		case "failed":
			return "payment_issue"
		case "checking":
			return "awaiting_confirmation"
		case "awaiting":
			return "awaiting_transfer"
		}
	}
	if o.Total > 0 && m.Net >= o.Total {
		if m.HeldByCarrier > 0 {
			return "collected_by_courier"
		}
		return "paid"
	}
	if m.Net > 0 {
		return "partially_paid"
	}
	return "unpaid"
}

func OrderStatusView(o FullOrder) string {
	switch o.DeliveryStatus {
	case "new":
		if o.Transfer != nil && o.Transfer.State == "failed" {
			return "payment_failed"
		}
		if o.Confirmation != nil && o.Confirmation.State == "no_reply" {
			return "confirmation_failed"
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
