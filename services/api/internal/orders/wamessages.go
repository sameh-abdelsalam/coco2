package orders

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/discounts"
	"coco/services/api/internal/events"
	"coco/services/api/internal/metachannels"
	"coco/services/api/internal/msglinks"
	"coco/services/api/internal/platform/money"
)

// The WhatsApp message of each order step (plan PLAN_wa_messages): one of the fixed templates
// (metachannels/templates.go) with this order's values, written on the outbox row as data so the
// worker reads nothing else. The merchant turns each message on or off (store_settings.wa_messages).

// WAMessages is the merchant's choices for the messages (Settings > رسائل واتساب). Zero values are the
// defaults: every message on, free text inside the customer's 24 hours on, no confirm reminders.
// The reply time, the auto cancel and the transfer reminder stay where they were set before (the
// confirmation settings and each payment method), so each choice lives in one place.
type WAMessages struct {
	// Off lists the template keys turned off (order_confirmed, payment_received, order_cancelled,
	// order_shipped, order_delivered).
	Off      []string `json:"off,omitempty"`
	FreeText *bool    `json:"freeText,omitempty"` // read by the sender (metachannels/wasend.go)

	ConfirmReminder ConfirmReminder `json:"confirmReminder"`
	// PaymentDiscountID: a code offered in the transfer reminder ("" sends the plain reminder).
	PaymentDiscountID string `json:"paymentDiscountId,omitempty"`
	// NotPaid: "cancel" cancels an order whose transfer did not arrive by its deadline; otherwise
	// it waits under «يحتاج إجراء» with the reason.
	NotPaid string `json:"notPaid,omitempty"`
	// PayMinutes is the countdown of the payment page (CoCo Pay), 0 for its own 10 minutes.
	PayMinutes int `json:"payMinutes,omitempty"`
	// Quiet hours (store time, 0-23; From > To wraps midnight), one value for the confirm reminders
	// and the cart messages (storefront/recovery_send.go); nil = DefaultQuiet. The request, the
	// answers and the transfer messages go at once (their times are short).
	Quiet *QuietHours `json:"quiet,omitempty"`
}

// ConfirmReminder: reminders of an unanswered confirmation request.
type ConfirmReminder struct {
	Count        int     `json:"count"`        // 0 (off), 1 or 2
	AfterHours   float64 `json:"afterHours"`   // after the request reached the customer; the second as long again
	At           *int    `json:"at,omitempty"` // the hour (0-23, store time) it goes at, when AfterHours is whole days
	ShowDeadline bool    `json:"showDeadline"` // the line «آخر ميعاد للتأكيد»
	DiscountID   string  `json:"discountId,omitempty"`
}

// QuietHours: no reminder between From and To while Enabled.
type QuietHours struct {
	Enabled bool `json:"enabled"`
	From    int  `json:"from"`
	To      int  `json:"to"`
}

// UnmarshalJSON reads a quiet value saved before Enabled existed ({from, to}) as on, as it meant then.
func (q *QuietHours) UnmarshalJSON(raw []byte) error {
	type plain QuietHours
	p := plain{Enabled: true}
	if err := json.Unmarshal(raw, &p); err != nil {
		return err
	}
	*q = QuietHours(p)
	return nil
}

// DefaultQuiet is what a store that never chose gets: no reminder at night.
var DefaultQuiet = QuietHours{Enabled: true, From: 23, To: 9}

// QuietOrDefault is the store's quiet hours, the default when never saved.
func (m WAMessages) QuietOrDefault() QuietHours {
	if m.Quiet == nil {
		return DefaultQuiet
	}
	return *m.Quiet
}

// Quiet reports whether hour (0-23, store time) falls in the quiet hours.
func (q QuietHours) Quiet(hour int) bool {
	switch {
	case !q.Enabled || q.From == q.To:
		return false
	case q.From < q.To:
		return hour >= q.From && hour < q.To
	}
	return hour >= q.From || hour < q.To
}

func (m WAMessages) off(key string) bool {
	for _, k := range m.Off {
		if k == key {
			return true
		}
	}
	return false
}

// SwitchableMessages are the messages the merchant may turn off; the confirmation request and the
// pay message follow the confirmation settings (the order waits on them).
var SwitchableMessages = map[string]bool{
	"order_confirmed": true, "payment_received": true, "order_cancelled": true, "order_shipped": true, "order_delivered": true,
}

// Validate returns the first problem of a setting the merchant saves, or "".
func (m WAMessages) Validate() string {
	for _, k := range m.Off {
		if !SwitchableMessages[k] {
			return "رسالة غير معروفة في الرسائل المتوقفة."
		}
	}
	r := m.ConfirmReminder
	switch {
	case r.Count < 0 || r.Count > 2:
		return "عدد تذكيرات التأكيد من 0 إلى 2."
	case r.Count > 0 && (r.AfterHours < 0.5 || r.AfterHours > 48):
		return "موعد تذكير التأكيد بين نصف ساعة ويومين."
	case r.At != nil && (*r.At < 0 || *r.At > 23):
		return "ساعة تذكير التأكيد بين 0 و23."
	case m.NotPaid != "" && m.NotPaid != "cancel":
		return "اختيار غير معروف لما يحدث عند عدم الدفع."
	case m.PayMinutes < 0 || m.PayMinutes > 60:
		return "عدّاد صفحة الدفع من دقيقة إلى 60 دقيقة."
	case m.Quiet != nil && (m.Quiet.From < 0 || m.Quiet.From > 23 || m.Quiet.To < 0 || m.Quiet.To > 23):
		return "اختر ساعات الهدوء بين 0 و23."
	}
	return ""
}

// linkBase is CoCo's address for message links (https://<BASE_DOMAIN>); empty sends no link buttons.
var linkBase = ""

// SetLinkBase sets the address message links are written with (main, once at start).
func SetLinkBase(base string) { linkBase = strings.TrimSuffix(base, "/") }

// waValues are the values every order template may use.
func (s *step) waValues() map[string]string {
	o := s.order
	address := addressText(o)
	if address == "" {
		address = "لم يُسجّل بعد"
	}
	return map[string]string{
		"name": FirstName(o.CustomerName), "store": s.settings.StoreName, "order": o.OrderNumber,
		"total": o.Total.Format(), "shipping": shippingText(o.ShippingFee), "address": address,
	}
}

// FirstName greets with the first word of the name, as people do (orders and cart messages).
func FirstName(full string) string {
	if f := strings.Fields(full); len(f) > 0 {
		return f[0]
	}
	return full
}

// ItemText names one product for a message: "قميص (أبيض / L) × 2" (orders and cart messages; the
// total is in the message, the prices on the order page).
func ItemText(name, variant string, qty int) string {
	if variant != "" {
		name += " (" + variant + ")"
	}
	return fmt.Sprintf("%s × %d", name, qty)
}

func itemTexts(items []OrderItem) []string {
	out := make([]string, 0, len(items))
	for _, it := range items {
		out = append(out, ItemText(it.Name, it.Variant, it.Quantity))
	}
	return out
}

// waQueue writes one template message of this order to the outbox, unless the merchant turned it off
// or the store sends no WhatsApp (no official number for confirmations, or the customer has none).
// kind is the outbox kind the worker and reports already know (confirmation, reply, payment_link, ...);
// link names what the message's link button opens ("" when it has none).
func (s *step) waQueue(kind, key string, extra map[string]string, link, linkRef string) error {
	if s.settings.WA.off(key) || !s.rules.WhatsAppReady || !hasWhatsApp(s.order) {
		return nil
	}
	values := s.waValues()
	for k, v := range extra {
		values[k] = v
	}
	return QueueTemplate(s.ctx, s.tx, s.tid, s.order.ID, kind, IntlPhone(s.order.CustomerPhone), key, itemTexts(s.order.Items), values, link, linkRef)
}

// QueueTemplate writes one template message to the outbox: the order steps above and the cart
// reminders (storefront). items fill the template's products line (when it has one); link names
// what its link button opens, behind a message link (msglinks). orderID is "" for a cart.
func QueueTemplate(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID, kind, phone, key string, items []string, values map[string]string, link, linkRef string) error {
	c, ok := metachannels.FindCopy(key)
	if !ok {
		return fmt.Errorf("unknown WhatsApp template %s", key)
	}
	if c.Items {
		values[metachannels.ItemsSlot] = metachannels.ItemsText(items)
	}
	if link != "" && linkBase != "" {
		token, err := msglinks.New(ctx, tx, tid, link, linkRef)
		if err != nil {
			return err
		}
		values["link"], values["url"] = token, linkBase+"/m/"+token
	}
	data, err := json.Marshal(metachannels.OutboxData{Key: key, Values: values})
	if err != nil {
		return err
	}
	// The text is what the dashboard's message log shows (the worker sends from data).
	text := c.FillText(values)
	if values["url"] != "" {
		text += "\n" + values["url"]
	}
	_, err = tx.Exec(ctx, `INSERT INTO whatsapp_outbox (tenant_id, order_id, kind, phone, text, data)
		VALUES ($1, NULLIF($2, '')::uuid, $3, $4, $5, $6)`, tid, orderID, kind, phone, text, data)
	if err == nil {
		events.Wake(tx, events.WakeWADeliver)
	}
	return err
}

// restText is what the customer pays the courier: the amount, or that nothing is left to pay.
func restText(due money.Piasters) string {
	if due <= 0 {
		return "لا شيء، الطلب مدفوع بالكامل"
	}
	return due.Format()
}

// payMessage queues a message with the pay button (the order's pay code behind a message link): the
// confirmation of a prepaid order, or the transfer reminder (with the merchant's code when set and
// still usable today).
func (s *step) payMessage(kind, key string) error {
	code, err := payCode(s.ctx, s.tx, s.tid, s.order.ID)
	if err != nil {
		return err
	}
	values := map[string]string{"due": MoneySummary(s.order).PrepaidMissing.Format(), "deadline": waDeadline(s.order, s.loc)}
	if key == "payment_reminder" {
		if key, err = s.withCoupon(key, s.settings.WA.PaymentDiscountID, values); err != nil {
			return err
		}
	}
	return s.waQueue(kind, key, values, msglinks.Pay, code)
}

// withCoupon adds the code and its value when the merchant chose one that works today, and returns
// the template that carries it (key + "_code"); otherwise the plain one.
func (s *step) withCoupon(key, discountID string, values map[string]string) (string, error) {
	code, value, ok, err := discounts.ActiveCoupon(s.ctx, s.tx, s.tid, discountID, s.today())
	if err != nil || !ok {
		return key, err
	}
	values["code"], values["discount"] = code, value
	return key + "_code", nil
}

var arDays = []string{"الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"}

// waTime writes a time with its day as the customer reads it: "الخميس 10/12، 8:05 م" (a date is digits, owner 2026-12-14).
func waTime(t time.Time, loc *time.Location) string {
	t = t.In(loc)
	h, part := t.Hour()%12, "ص"
	if t.Hour() >= 12 {
		part = "م"
	}
	if h == 0 {
		h = 12
	}
	return fmt.Sprintf("%s %d/%d، %d:%02d %s", arDays[t.Weekday()], t.Day(), int(t.Month()), h, t.Minute(), part)
}

// waDeadline is the transfer's deadline.
func waDeadline(o FullOrder, loc *time.Location) string {
	if o.Transfer == nil {
		return "قريبًا"
	}
	d, err := time.Parse(time.RFC3339, o.Transfer.Deadline)
	if err != nil {
		return "قريبًا"
	}
	return waTime(d, loc)
}
