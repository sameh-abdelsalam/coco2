package whatsapp

import (
	"fmt"
	"time"

	"koko/services/api/internal/orders"
)

type ConfirmationRules struct {
	NumberAge             string   // old | new
	WhatsAppEnabled       bool
	AutoSend              bool
	ReplyHours            float64
	AutoCancelHours       float64
	CallAbove             *float64
	TrustedRate           *int
}

func CanUseWhatsApp(o orders.FullOrder, waConnected bool, r ConfirmationRules) bool {
	return waConnected && r.WhatsAppEnabled && (o.CustomerHasWhatsApp == nil || *o.CustomerHasWhatsApp)
}

func setConf(o *orders.FullOrder, state, channel, text, note string, sentAt *time.Time) {
	c := &orders.ConfirmationCheck{State: state, Channel: channel, CustomerNote: note}
	if sentAt != nil {
		c.SentAt = sentAt.UTC().Format(time.RFC3339)
	} else if o.Confirmation != nil {
		c.SentAt = o.Confirmation.SentAt
	}
	o.Confirmation = c
	o.History = append(o.History, orders.OrderEvent{
		At:   time.Now().UTC().Format(time.RFC3339),
		Kind: "message",
		Text: text,
	})
	*o = orders.WithDerived(*o)
}

// StartConfirmation runs after order creation or transfer match.
func StartConfirmation(o *orders.FullOrder, waConnected bool, r ConfirmationRules, now time.Time) {
	if o.DeliveryStatus != "new" || (o.Confirmation != nil && o.Confirmation.State == "confirmed") {
		return
	}
	if orders.MoneySummary(*o).PrepaidMissing > 0 {
		return
	}
	callNeeded := r.CallAbove != nil && o.Total >= *r.CallAbove
	if r.TrustedRate != nil && o.DeliverySuccessRate >= *r.TrustedRate && !callNeeded {
		orders.ConfirmOrder(o, false, "trusted", orders.Actor{Name: fmt.Sprintf("تأكيد تلقائي، نسبة استلام العميل %d%%", o.DeliverySuccessRate)}, false)
		return
	}
	if CanUseWhatsApp(*o, waConnected, r) && r.AutoSend {
		setConf(o, "waiting_reply", "whatsapp", fmt.Sprintf("أُرسلت رسالة التأكيد عبر واتساب، ومهلة الرد %.0f ساعة", r.ReplyHours), "", &now)
		return
	}
	msg := "الطلب بانتظار تأكيدك بالهاتف"
	if CanUseWhatsApp(*o, waConnected, r) {
		msg = "الطلب بانتظار إرسال رسالة التأكيد من صفحة الطلب"
	}
	setConf(o, "manual", "manual", msg, "", nil)
}

// CustomerReply handles a WhatsApp reply mapped to confirm | change | cancel | stop.
func CustomerReply(o *orders.FullOrder, reply, note string, r ConfirmationRules) {
	if o.DeliveryStatus != "new" {
		return
	}
	switch reply {
	case "confirm":
		if r.CallAbove != nil && o.Total >= *r.CallAbove {
			setConf(o, "call_needed", "whatsapp", fmt.Sprintf("أكد العميل عبر واتساب، والطلب %.0f ج.م يحتاج اتصالًا هاتفيًا أيضًا", o.Total), "", nil)
			return
		}
		if err := orders.ConfirmOrder(o, false, "whatsapp", orders.Actor{Name: "العميل عبر واتساب"}, false); err != "" {
			setConf(o, "manual", "whatsapp", "أكد العميل عبر واتساب، لكن "+err, "", nil)
		}
	case "change":
		msg := "طلب العميل تعديلًا عبر واتساب"
		if note != "" {
			msg += ": " + note
		}
		setConf(o, "change_requested", "whatsapp", msg, note, nil)
	case "cancel":
		if err := orders.CancelOrder(o, "طلب العميل الإلغاء عبر واتساب", "auto", orders.Actor{Name: "العميل عبر واتساب"}); err != "" {
			setConf(o, "declined", "whatsapp", "طلب العميل إلغاء الطلب عبر واتساب، لكن "+err, "", nil)
		}
	case "stop":
		setConf(o, "manual", "whatsapp", "طلب العميل إيقاف الرسائل، فلن تُرسل له رسائل أخرى", "", nil)
	}
}

// ExpireConfirmations marks waiting_reply as no_reply after ReplyHours and auto-cancels after AutoCancelHours.
func ExpireConfirmations(ords []*orders.FullOrder, r ConfirmationRules, now time.Time) {
	for _, o := range ords {
		if o.DeliveryStatus != "new" || o.Confirmation == nil || o.Confirmation.SentAt == "" {
			continue
		}
		sentAt, err := time.Parse(time.RFC3339, o.Confirmation.SentAt)
		if err != nil {
			continue
		}
		hours := now.Sub(sentAt).Hours()
		if r.AutoCancelHours > 0 && hours >= r.AutoCancelHours && (o.Confirmation.State == "waiting_reply" || orders.ConfirmationNeedsMerchant[o.Confirmation.State]) {
			orders.CancelOrder(o, fmt.Sprintf("لم يؤكد العميل خلال %.0f ساعة (إلغاء تلقائي)", r.AutoCancelHours), "auto", orders.Actor{Name: "النظام"})
			continue
		}
		if o.Confirmation.State == "waiting_reply" && hours >= r.ReplyHours {
			setConf(o, "no_reply", "whatsapp", fmt.Sprintf("فشل التأكيد التلقائي: لم يرد العميل خلال %.0f ساعة", r.ReplyHours), "", nil)
		}
	}
}
