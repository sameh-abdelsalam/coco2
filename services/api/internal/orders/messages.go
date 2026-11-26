package orders

import (
	"fmt"
	"strings"

	"koko/services/api/internal/platform/money"
)

// The WhatsApp messages sent to the customer in the store's name: the confirmation request and the
// answer after each reply. Each is a template the merchant can change in Settings > تأكيد الطلبات;
// an empty one uses the default below (the wording the owner approved on 2026-11-26). WhatsApp
// shows *text* in bold. The same defaults and placeholders are in the dashboard
// (src/lib/order-flow/messages.ts), which shows the preview.

const (
	defaultRequestTemplate   = "مرحبًا *{name}*\nشكرًا لطلبك من *{store}*\n\n*طلب رقم {order}*\n{items}\nالشحن: {shipping}\n*الإجمالي: {total}*\n{payment}\nالعنوان: {address}\n\n*للرد اكتب رقمًا واحدًا:*\n*1*  تأكيد الطلب\n*2*  تعديل الطلب\n*3*  إلغاء الطلب"
	defaultConfirmedTemplate = "تم تأكيد طلبك *{order}*\nنجهزه الآن، ونرسل لك رقم الشحنة عند خروجه.\nشكرًا لثقتك في *{store}*"
	defaultChangeTemplate    = "وصلنا طلب التعديل على طلبك *{order}*\nسنتواصل معك قريبًا لتعديل الطلب."
	defaultCancelledTemplate = "تم إلغاء طلبك *{order}* بناءً على طلبك.\nيسعدنا خدمتك في أي وقت."
)

// ReplyPoll is the poll sent right after the confirmation request: tapping an option answers like
// typing its number (Koko Done turns a vote into the reply "1", "2" or "3", in this order).
var ReplyPoll = Poll{Question: "اختر ردك على الطلب", Options: []string{"تأكيد الطلب", "تعديل الطلب", "إلغاء الطلب"}}

// Poll is a WhatsApp poll with one choice.
type Poll struct {
	Question string   `json:"question"`
	Options  []string `json:"options"`
}

// messageTemplates are the merchant's templates; empty fields use the defaults.
type messageTemplates struct {
	Request, Confirmed, Change, Cancelled string
}

func orDefault(tpl, def string) string {
	if strings.TrimSpace(tpl) == "" {
		return def
	}
	return tpl
}

// renderMessage fills a template with the order's details.
func renderMessage(tpl, storeName string, o FullOrder) string {
	return strings.NewReplacer(
		"{name}", o.CustomerName,
		"{store}", storeName,
		"{order}", o.OrderNumber,
		"{items}", itemsLines(o.Items),
		"{shipping}", shippingText(o.ShippingFee),
		"{total}", o.Total.Format(),
		"{payment}", paymentText(o),
		"{address}", addressText(o),
	).Replace(tpl)
}

// itemsLines lists the pieces, one per line: "- قميص كتان (أبيض / L) × 1".
func itemsLines(items []OrderItem) string {
	lines := make([]string, 0, len(items))
	for _, it := range items {
		name := it.Name
		if it.Variant != "" {
			name += " (" + it.Variant + ")"
		}
		lines = append(lines, fmt.Sprintf("- %s × %d", name, it.Quantity))
	}
	return strings.Join(lines, "\n")
}

func shippingText(fee money.Piasters) string {
	if fee <= 0 {
		return "مجاني"
	}
	return fee.Format()
}

// paymentText says how the customer pays, like the payment plans of the create-order page.
func paymentText(o FullOrder) string {
	switch o.PaymentPlan {
	case "wallet":
		if o.PaymentChannel != "" {
			return "الدفع: تحويل كامل عبر " + o.PaymentChannel
		}
		return "الدفع: تحويل كامل"
	case "deposit":
		return fmt.Sprintf("الدفع: %s مقدمًا، والباقي عند الاستلام", o.DepositAmount.Format())
	}
	return "الدفع عند الاستلام"
}

func addressText(o FullOrder) string {
	parts := []string{}
	for _, p := range []string{o.CustomerGovernorate, o.CustomerArea, o.CustomerAddress} {
		if p = strings.TrimSpace(p); p != "" {
			parts = append(parts, p)
		}
	}
	return strings.Join(parts, "، ")
}
