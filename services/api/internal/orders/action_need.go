package orders

import (
	"fmt"
	"unicode/utf8"
)

// ActionLink makes some words of a line a link: Text is those words as they appear in the line,
// To a dashboard path ("/settings/whatsapp") or an https address (Meta's pages).
type ActionLink struct {
	Text string `json:"text"`
	To   string `json:"to"`
}

// ActionNeed is why an order waits for the merchant (owner 2026-12-17, one status «يحتاج إجراء»):
// the problem and what to do, one line each, written here only so every page says the same.
// Hint is a small line under them (where a setting changes this); Support adds CoCo Orders
// support's WhatsApp next to the action.
type ActionNeed struct {
	Problem  string      `json:"problem"`
	Action   string      `json:"action"`
	Link     *ActionLink `json:"link,omitempty"`
	Hint     string      `json:"hint,omitempty"`
	HintLink *ActionLink `json:"hintLink,omitempty"`
	Support  bool        `json:"support,omitempty"`
}

const (
	pathTemplates       = "/settings/templates"
	pathChannels        = "/settings/whatsapp"
	pathConfirmSettings = "/settings/confirmation"
	pathMessages        = "/messages"
	metaBilling         = "https://business.facebook.com/billing_hub/accounts"
	metaManager         = "https://business.facebook.com/wa/manage/home/"
)

// sendFixes are what to do about a WhatsApp message that did not reach the customer, by the fix
// the send failure names (ConfirmationCheck.Fix, from Meta's code in metachannels/send_errors.go).
var sendFixes = map[string]ActionNeed{
	"billing":   {Action: "أضف وسيلة دفع وحدد العملة من الفوترة في Meta Business Suite، ثم أعد إرسال الرسالة.", Link: &ActionLink{"الفوترة", metaBilling}},
	"call":      {Action: "اتصل بالعميل هاتفيًا، ثم أكّد الطلب أو ألغه."},
	"phone":     {Action: "صحّح رقم العميل في الطلب، ثم أعد إرسال الرسالة."},
	"manager":   {Action: "راجع حالة الحساب وجودة الرقم في WhatsApp Manager، أو اتصل بالعميل هاتفيًا.", Link: &ActionLink{"WhatsApp Manager", metaManager}},
	"name":      {Action: "انتظر اعتماد اسم الرقم في WhatsApp Manager، أو اتصل بالعميل هاتفيًا.", Link: &ActionLink{"WhatsApp Manager", metaManager}},
	"templates": {Action: "أعد إرسال القوالب للمراجعة من «قوالب رسائل واتساب» في الإعدادات، ثم أعد إرسال الرسالة.", Link: &ActionLink{"«قوالب رسائل واتساب»", pathTemplates}},
	"reconnect": {Action: "أعد ربط الرقم من «رقم واتساب»، ثم أعد إرسال الرسالة.", Link: &ActionLink{"«رقم واتساب»", pathChannels}},
	"support":   {Action: "اتصل بالعميل هاتفيًا، وتواصل مع دعم كوكو أوردرز.", Support: true},
}

// ActionNeedOf is the problem of an order that waits for the merchant and what to do, or nil.
// The order must be derived.
func ActionNeedOf(o FullOrder, ctx RuleContext) *ActionNeed {
	if o.PaymentStatus == "payment_issue" {
		return &ActionNeed{Problem: "انتهت مهلة التحويل ولم يصل المبلغ.", Action: "ذكّر العميل بالتحويل، أو حوّل الطلب إلى الدفع عند الاستلام، أو ألغه."}
	}
	// A confirmation step waits for a missing deposit first; a message that did not arrive shows anyway.
	if c := o.Confirmation; o.DeliveryStatus == "new" && c != nil && ConfirmationNeedsMerchant[c.State] &&
		(MoneySummary(o).PrepaidMissing == 0 || c.State == "send_failed") {
		return confirmationNeed(*c)
	}
	if due := RefundDue(o, ctx); due > 0 {
		return &ActionNeed{Problem: fmt.Sprintf("مبلغ %s مستحق للعميل.", due.Format()),
			Action: "رد المبلغ من «رد المبلغ للعميل» في صفحة الطلب.", Link: &ActionLink{"«رد المبلغ للعميل»", "/orders/" + o.ID}}
	}
	if o.DeliveryStatus == "lost" && lostNotStore(o) && MoneySummary(o).Compensation == 0 {
		return &ActionNeed{Problem: "الشحنة مفقودة ولم يصل تعويض شركة الشحن بعد.",
			Action: "عند وصول التعويض سجّله من «تسجيل تعويض شركة الشحن» في صفحة الطلب.", Link: &ActionLink{"«تسجيل تعويض شركة الشحن»", "/orders/" + o.ID}}
	}
	return nil
}

// NeedsActionReason is ActionNeedOf's problem line, or "": stored on the order for the tab, its
// counter and the sidebar.
func NeedsActionReason(o FullOrder, ctx RuleContext) string {
	return problemOf(ActionNeedOf(o, ctx))
}

// confirmationNeed: the confirmation stopped on the merchant. Why is the line written when it
// stopped (with the amounts, the customer's words, Meta's reason); an order saved before it was
// kept reads its state's line.
func confirmationNeed(c ConfirmationCheck) *ActionNeed {
	n := ActionNeed{Action: "اتصل بالعميل، ثم أكّد الطلب أو ألغه."}
	switch c.State {
	case "no_reply":
		n.Problem = "لم يرد العميل على رسالة التأكيد التلقائية على واتساب في المهلة."
	case "call_needed":
		n.Problem = "الطلب يحتاج مكالمة قبل التأكيد."
		n.Hint, n.HintLink = "يمكن تغيير ذلك من «رسائل التأكيد والتذكير».", &ActionLink{"رسائل التأكيد والتذكير", pathConfirmSettings}
	case "change_requested":
		n.Problem = "أرسل العميل رسالة بخصوص الطلب."
		n.Action, n.Link = "اقرأ المحادثة ورد على العميل، ثم أكّد الطلب أو عدّله أو ألغه.", &ActionLink{"المحادثة", pathMessages}
	case "declined":
		n.Problem = "طلب العميل إلغاء الطلب على واتساب، وتعذّر إلغاؤه."
		n.Action = "ألغِ الطلب من صفحة الطلب."
	case "confirm_blocked":
		n.Problem = "أكّد العميل على واتساب، وتعذّر تأكيد الطلب."
		n.Action = "عدّل الطلب أو أكمل المخزون، ثم أكّده."
	case "send_failed":
		n.Problem = "لم تصل رسالة واتساب إلى العميل."
		n.Action = "اتصل بالعميل هاتفيًا، أو أعد إرسال الرسالة بعد حل المشكلة."
		if f, ok := sendFixes[c.Fix]; ok {
			n.Action, n.Link, n.Support = f.Action, f.Link, f.Support
		}
	}
	if c.Why != "" {
		n.Problem = c.Why
	}
	return &n
}

// quote shortens the customer's words for one line.
func quote(text string) string {
	const max = 120
	if utf8.RuneCountInString(text) <= max {
		return text
	}
	r := []rune(text)
	return string(r[:max]) + "…"
}
