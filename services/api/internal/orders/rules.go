package orders

import (
	"coco/services/api/internal/customers"
	"coco/services/api/internal/platform/money"
)

// ConfirmationLabels are the confirmation states, same as CONFIRMATION_LABELS in confirmation.ts.
var ConfirmationLabels = map[string]string{
	"manual":           "بانتظار تأكيدك",
	"sending":          "جارٍ الإرسال عبر واتساب",
	"waiting_reply":    "بانتظار رد العميل على واتساب",
	"no_reply":         "لم يرد العميل",
	"change_requested": "أرسل العميل رسالة",
	"declined":         "العميل طلب الإلغاء",
	"send_failed":      "تعذّر الإرسال عبر واتساب",
	"call_needed":      "يحتاج اتصالًا هاتفيًا",
	"confirm_blocked":  "تعذّر تأكيد الطلب",
	"confirmed":        "تم التأكيد",
}

// ConfirmationNeedsMerchant are the confirmation states where something went wrong and the merchant
// has to act: the order shows «يحتاج إجراء» (ActionNeedOf). "manual" is not one: a store without
// automatic confirmation confirms its new orders as usual (owner 2026-12-17).
var ConfirmationNeedsMerchant = map[string]bool{
	"no_reply": true, "change_requested": true, "declined": true, "send_failed": true, "call_needed": true, "confirm_blocked": true,
}

// ActionDone is the notification after each step succeeds, same as ACTION_DONE in rules.ts.
var ActionDone = map[string]string{
	"assign_carrier":    "تم إسناد الطلب",
	"set_tracking":      "تم حفظ رقم التتبع",
	"label_printed":     "سُجلت طباعة البوليصة",
	"confirm":           "تم تأكيد الطلب",
	"send_confirmation": "رسالة التأكيد في طريقها للإرسال عبر واتساب",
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
	"remind_transfer":   "تذكير التحويل في طريقه للعميل",
	"switch_cod":        "أصبح الدفع عند الاستلام",
	"request_prepay":    "سُجّل العربون",
	"refund":            "تم رد المبلغ للعميل",
	"compensation":      "تم تسجيل تعويض شركة الشحن",
	"release":           "بدأ تأكيد الطلب",
	"mark_fake":         "أُلغي الطلب الوهمي",
	"drop_duplicate":    "أُلغي الطلب المكرر",
}

// FinalStatuses are the stored statuses that close an order (it can only be reopened).
var FinalStatuses = []string{"cancelled_before_ship", "delivery_refused", "full_return", "exchanged", "lost"}

// IsShipped reports whether the order has left the store, same as isShipped in rules.ts.
func IsShipped(o FullOrder) bool {
	switch o.DeliveryStatus {
	case "shipped", "delivered", "delivery_refused", "partial_return", "full_return", "exchanged", "lost":
		return true
	}
	return false
}

// ReturnCaseMoney is the part of a return case the order rules need.
type ReturnCaseMoney struct {
	OrderID        string         `json:"orderId"`
	MoneyStatus    string         `json:"moneyStatus"`
	PaidByCustomer money.Piasters `json:"paidByCustomer"`
	CustomerShare  money.Piasters `json:"customerShare"`
	Surcharge      money.Piasters `json:"surcharge,omitempty"`
}

// CustomerBalance is positive when the store owes the customer, same as customerBalance in
// returns-store.ts.
func (c ReturnCaseMoney) CustomerBalance() money.Piasters {
	return c.PaidByCustomer - c.CustomerShare - c.Surcharge
}

// RuleContext is what the rules need from outside the order.
type RuleContext struct {
	// WhatsAppReady is true when the store's WhatsApp is linked and confirmation by WhatsApp is on.
	WhatsAppReady bool
	// ConfirmReady adds that Meta approved the confirmation request template (see whatsappReady).
	ConfirmReady bool
	// ReturnCases holds the open cases of the orders being judged only (audit A24); each order
	// reads its own.
	ReturnCases []ReturnCaseMoney
}

// RefundDue is money the store still owes the customer: a cancelled paid order, a lost shipment
// settled by refund, or open return cases. Same as refundDue in rules.ts.
func RefundDue(o FullOrder, ctx RuleContext) money.Piasters {
	net := max(MoneySummary(o).Net, 0)
	switch o.DeliveryStatus {
	case "cancelled_before_ship":
		return net
	case "lost":
		if o.Lost != nil && o.Lost.Resolution == "refund" {
			return net
		}
		return 0
	}
	var owed money.Piasters
	for _, c := range ctx.ReturnCases {
		if c.OrderID == o.ID && c.MoneyStatus == "refund_pending" {
			owed += max(c.CustomerBalance(), 0)
		}
	}
	return min(owed, net)
}

// ActionRule describes one step the dashboard can offer for an order.
type ActionRule struct {
	ID       string
	Label    string
	Group    string // delivery | money
	Tone     string // primary | normal | danger
	From     []string
	When     func(o FullOrder, ctx RuleContext) bool
	Blocked  func(o FullOrder) string
	NeedsPin bool
	// Held steps are the only ones a held order has, and no other order has them (review.go).
	Held bool
}

func waitingTransfer(o FullOrder) string {
	if missing := MoneySummary(o).PrepaidMissing; missing > 0 {
		return "لم يصل التحويل بعد (المطلوب " + missing.Format() + ")"
	}
	return ""
}

// depositBeforeProcess is the engine's own check in stepProcess: a critical customer pays a
// deposit before the order is prepared. The step is shown blocked with the same reason, so the
// screen never offers a step the engine then refuses (found by the e2e money walk, 2026-12-03).
func depositBeforeProcess(o FullOrder) string {
	if why := waitingTransfer(o); why != "" {
		return why
	}
	if o.CustomerTier == customers.TierCritical && MoneySummary(o).Transferred <= 0 {
		return "يلزم تسجيل عربون أولًا: تقييم العميل «خطر جدًا»"
	}
	return ""
}

func hasWhatsApp(o FullOrder) bool { return o.CustomerHasWhatsApp == nil || *o.CustomerHasWhatsApp }

// beforeShipping is an order that can still be paid for and sent: new, confirmed or processing.
func beforeShipping(o FullOrder) bool {
	return !IsShipped(o) && o.DeliveryStatus != "cancelled_before_ship"
}

// lostNotStore matches the dashboard's `o.lost?.bearer !== 'store'` (true when there is no record).
func lostNotStore(o FullOrder) bool { return o.Lost == nil || o.Lost.Bearer != "store" }

// ActionRules are the steps in the order the dashboard shows them, same as ACTION_RULES in rules.ts.
var ActionRules = []ActionRule{
	{ID: "release", Label: "طلب سليم", Group: "delivery", Tone: "primary", Held: true},
	{ID: "mark_fake", Label: "طلب وهمي", Group: "delivery", Tone: "danger", Held: true},
	{ID: "drop_duplicate", Label: "إلغاء المكرر", Group: "delivery", Tone: "danger", Held: true,
		When: func(o FullOrder, _ RuleContext) bool { return o.Review.Kind == "duplicate" }},
	{ID: "confirm", Label: "تأكيد الطلب", Group: "delivery", Tone: "primary", From: []string{"new"}, Blocked: waitingTransfer},
	{ID: "send_confirmation", Label: "إرسال رسالة التأكيد عبر واتساب", Group: "delivery", Tone: "normal", From: []string{"new"},
		When: func(o FullOrder, ctx RuleContext) bool {
			return ctx.ConfirmReady && hasWhatsApp(o) && MoneySummary(o).PrepaidMissing == 0 &&
				(o.Confirmation == nil || o.Confirmation.State != "waiting_reply")
		}},
	{ID: "process", Label: "بدء التجهيز", Group: "delivery", Tone: "primary", From: []string{"confirmed"}, Blocked: depositBeforeProcess},
	{ID: "ship", Label: "تسليم لشركة الشحن", Group: "delivery", Tone: "primary", From: []string{"processing"}, Blocked: waitingTransfer},
	{ID: "deliver", Label: "تم التوصيل", Group: "delivery", Tone: "primary", From: []string{"shipped"}},
	{ID: "cancel", Label: "إلغاء الطلب", Group: "delivery", Tone: "danger", From: []string{"new", "confirmed", "processing"}},
	{ID: "refuse", Label: "تم الرفض", Group: "delivery", Tone: "danger", From: []string{"shipped"}},
	{ID: "return", Label: "تسجيل مرتجع", Group: "delivery", Tone: "normal", From: []string{"delivered", "partial_return"}},
	{ID: "exchange", Label: "تسجيل استبدال", Group: "delivery", Tone: "normal", From: []string{"delivered", "partial_return"}},
	{ID: "lost", Label: "الشحنة مفقودة أو تالفة", Group: "delivery", Tone: "danger", From: []string{"shipped"}},
	{ID: "reopen", Label: "إعادة فتح الطلب", Group: "delivery", Tone: "normal", From: FinalStatuses, NeedsPin: true},
	{ID: "confirm_transfer", Label: "تأكيد التحويل يدويًا", Group: "money", Tone: "primary",
		When: func(o FullOrder, _ RuleContext) bool {
			return MoneySummary(o).PrepaidMissing > 0 && o.Transfer != nil && beforeShipping(o)
		}},
	{ID: "remind_transfer", Label: "تذكير العميل بالتحويل", Group: "money", Tone: "normal",
		When: func(o FullOrder, _ RuleContext) bool {
			// Only before shipping: reminding a cancelled, delivered or refused order asks the
			// customer to pay for an order that will not come (the automatic reminder already
			// skips a cancelled order; the button must too).
			return MoneySummary(o).PrepaidMissing > 0 && o.Transfer != nil && beforeShipping(o) &&
				(o.Transfer.State == "failed" || o.Transfer.State == "awaiting") && hasWhatsApp(o)
		}},
	{ID: "switch_cod", Label: "تحويله إلى دفع عند الاستلام", Group: "money", Tone: "normal",
		When: func(o FullOrder, _ RuleContext) bool {
			return MoneySummary(o).PrepaidMissing > 0 && o.Transfer != nil && !IsShipped(o) && o.DeliveryStatus != "cancelled_before_ship"
		}},
	// A cash on delivery order before shipping: the merchant records a deposit agreed with the
	// customer (owner, 2026-12-02).
	{ID: "request_prepay", Label: "تسجيل عربون", Group: "money", Tone: "normal",
		When: func(o FullOrder, _ RuleContext) bool {
			return PaymentPlanOf(o) == "cod" && o.Transfer == nil && !IsShipped(o) && o.DeliveryStatus != "cancelled_before_ship"
		}},
	{ID: "refund", Label: "رد المبلغ للعميل", Group: "money", Tone: "primary", NeedsPin: true,
		When: func(o FullOrder, ctx RuleContext) bool { return RefundDue(o, ctx) > 0 }},
	{ID: "compensation", Label: "تسجيل تعويض شركة الشحن", Group: "money", Tone: "normal",
		When: func(o FullOrder, _ RuleContext) bool { return o.DeliveryStatus == "lost" && lostNotStore(o) }},
}

// RuleOf returns the rule of an action; ok is false when there is no such action.
func RuleOf(id string) (rule ActionRule, ok bool) {
	for _, r := range ActionRules {
		if r.ID == id {
			return r, true
		}
	}
	return ActionRule{}, false
}

// AvailableAction is one step offered for an order now, with why it is blocked (if it is).
type AvailableAction struct {
	ID       string  `json:"id"`
	Label    string  `json:"label"`
	Group    string  `json:"group"`
	Tone     string  `json:"tone"`
	Blocked  *string `json:"blocked"`
	NeedsPin bool    `json:"needsPin"`
}

// AvailableActions lists the steps offered for an order now, in display order, same as
// availableActions in rules.ts.
func AvailableActions(o FullOrder, ctx RuleContext) []AvailableAction {
	var out []AvailableAction
	held := Held(o)
	for _, r := range ActionRules {
		if r.Held != held {
			continue
		}
		if r.From != nil && !contains(r.From, o.DeliveryStatus) {
			continue
		}
		if r.When != nil && !r.When(o, ctx) {
			continue
		}
		a := AvailableAction{ID: r.ID, Label: r.Label, Group: r.Group, Tone: r.Tone, NeedsPin: r.NeedsPin}
		if r.Blocked != nil {
			if why := r.Blocked(o); why != "" {
				a.Blocked = &why
			}
		}
		out = append(out, a)
	}
	return out
}

// ErrActionNotAvailable is shown when a step is not offered in the order's current status.
const ErrActionNotAvailable = "هذا الإجراء غير متاح في حالة الطلب الحالية."

// CheckAction checks one step again right before it runs; it returns the error to show, or "".
func CheckAction(o FullOrder, id string, ctx RuleContext) string {
	for _, a := range AvailableActions(o, ctx) {
		if a.ID == id {
			if a.Blocked != nil {
				return *a.Blocked
			}
			return ""
		}
	}
	return ErrActionNotAvailable
}

// WaitsForTransfer reports whether the order waits for the customer's wallet transfer.
// The order must be derived.
func WaitsForTransfer(o FullOrder) bool {
	return o.PaymentStatus == "awaiting_transfer" || o.PaymentStatus == "awaiting_confirmation"
}

func contains(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}
