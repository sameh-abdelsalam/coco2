package orders

import (
	"strings"
	"testing"

	"koko/services/api/internal/platform/money"
)

func TestDefaultMessages(t *testing.T) {
	o := FullOrder{
		CustomerName: "أحمد علي", OrderNumber: "#ORD-10452",
		Items:               []OrderItem{{Name: "قميص كتان", Variant: "أبيض / L", Quantity: 1}, {Name: "حذاء جلد", Quantity: 2}},
		ShippingFee:         money.FromEGP(60),
		Total:               money.FromEGP(1290),
		CustomerGovernorate: "القاهرة", CustomerArea: "مدينة نصر",
	}
	req := confirmationText(flowSettings{StoreName: "متجر النور"}, o)
	for _, want := range []string{"مرحبًا *أحمد علي*", "*متجر النور*", "*طلب رقم #ORD-10452*", "- قميص كتان (أبيض / L) × 1", "- حذاء جلد × 2", "الدفع عند الاستلام", "العنوان: القاهرة، مدينة نصر"} {
		if !strings.Contains(req, want) {
			t.Errorf("request misses %q:\n%s", want, req)
		}
	}
	// The answers are the poll sent after the text, not numbers in the message (typing 1/2/3 still works).
	if strings.Contains(req, "*1*") || !strings.HasSuffix(req, "العنوان: القاهرة، مدينة نصر") {
		t.Errorf("request still lists the numbers:\n%s", req)
	}
	if got := replyAnswer(flowSettings{StoreName: "متجر النور"}, o, ReplyChange); got != "وصلنا طلب التعديل على طلبك *#ORD-10452*\nسنتواصل معك قريبًا لتعديل الطلب." {
		t.Errorf("change answer: %q", got)
	}
	// A merchant template replaces the default; an empty one keeps it.
	if got := replyAnswer(flowSettings{ReplyCancelled: "اتلغى {order}"}, o, ReplyCancel); got != "اتلغى #ORD-10452" {
		t.Errorf("custom cancel answer: %q", got)
	}
	if got := paymentText(FullOrder{PaymentPlan: "deposit", DepositAmount: money.FromEGP(100)}); !strings.Contains(got, "مقدمًا") {
		t.Errorf("deposit payment text: %q", got)
	}
}
