package orders

import (
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/platform/money"
)

var PaymentStatusLabels = map[string]string{
	"unpaid":                "عند الاستلام",
	"awaiting_transfer":     "انتظار التحويل",
	"awaiting_confirmation": "فحص التحويل",
	"partially_paid":        "مدفوع جزئيًا",
	"paid":                  "مدفوع بالكامل",
	"collected_by_courier":  "حصّله المندوب",
	"payment_issue":         "فشل التحويل",
	"refunded":              "تم رد المبلغ",
}

// Labels of the money movements, same as MONEY_KIND_LABELS in the dashboard's ledger.ts.
var MoneyKindLabels = map[string]string{
	"transfer":      "تحويل من العميل",
	"credit":        "رصيد من قطع مرتجعة",
	"cod_collected": "حصّله المندوب",
	"refund":        "رد للعميل",
	"remittance":    "ورّدته شركة الشحن",
	"compensation":  "تعويض من شركة الشحن",
	"charge":        "مبلغ محصّل من العميل على مرتجع",
}

// MoneySummary computes every number the order screens need from the ledger only, same as
// moneySummary in ledger.ts.
func MoneySummary(o FullOrder) MoneySummaryResult {
	var transferred, collected, refunded, remittedGross, remittanceFees, compensation, charges money.Piasters
	for _, e := range o.Ledger {
		switch e.Kind {
		case "transfer", "credit": // credit from returned pieces counts like money paid in advance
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
		case "charge": // return-case shares: not part of the order price, so not in Net
			charges += e.Amount
		}
	}
	plan := PaymentPlanOf(o)
	var prepaidRequired money.Piasters
	switch plan {
	case "wallet":
		prepaidRequired = o.Total
	case "deposit":
		prepaidRequired = min(o.DepositAmount, o.Total)
	}
	return MoneySummaryResult{
		Plan:            plan,
		Transferred:     transferred,
		Collected:       collected,
		Refunded:        refunded,
		Net:             transferred + collected - refunded,
		PrepaidRequired: prepaidRequired,
		// Refunded money is owed again: a paid order that was cancelled, refunded and reopened
		// must not ship for free because an old transfer line still counts as paid.
		PrepaidMissing: max(prepaidRequired-max(transferred-refunded, 0), 0),
		DueOnDelivery:  max(o.Total-(transferred+collected-refunded), 0),
		HeldByCarrier:   max(collected-remittedGross, 0),
		RemittedNet:     remittedGross - remittanceFees,
		RemittanceFees:  remittanceFees,
		Compensation:    compensation,
		Charges:         charges,
	}
}

// PaymentPlanOf is the order's payment plan, defaulting from the payment method.
func PaymentPlanOf(o FullOrder) string {
	if o.PaymentPlan != "" {
		return o.PaymentPlan
	}
	if o.PaymentMethod == "online" {
		return "wallet"
	}
	return "cod"
}

// DerivePaymentStatus is the payment status that matches the ledger and the transfer the order
// waits for, same as derivePaymentStatus in ledger.ts.
func DerivePaymentStatus(o FullOrder) string {
	m := MoneySummary(o)
	// A partial refund on a live order is not "refunded": the rest is still paid or still due.
	// It is refunded when nothing of the customer's money is kept, or the order closed by a
	// return, refusal, exchange, loss or cancellation and the refund settled it.
	if m.Refunded > 0 && (m.Net <= 0 || contains(FinalStatuses, o.DeliveryStatus)) {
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

// NewMoneyEntry is one ledger line with a fresh id and the current time, same as newEntry in ledger.ts.
func NewMoneyEntry(e MoneyEntry, now time.Time) MoneyEntry {
	e.ID = "mn_" + uuid.NewString()[:8]
	e.At = now.UTC().Format(time.RFC3339Nano)
	return e
}
