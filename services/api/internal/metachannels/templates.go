package metachannels

import (
	"fmt"
	"regexp"
	"strings"
)

// The fixed WhatsApp templates every store gets on its official number (plan PLAN_wa_messages,
// owner 2026-12-08): light Egyptian copy, the waving hand next to the name in greetings, products one
// per line (a copy of the template for 1 to MaxLines lines). Slots are named here ({name}) and become
// Meta's {{n}} in order of first use. Every link button opens CoCo's message link
// https://<base>/m/<token> (orders.MessageLink), which sends the customer wherever the store uses.

// MaxLines is the most product lines a template shows; more items end with "و N منتجات أخرى".
const MaxLines = 10

const wave = "\U0001F44B"

// Template categories as Meta names them.
const (
	CatUtility   = "UTILITY"
	CatMarketing = "MARKETING"
	CatAuth      = "AUTHENTICATION"
)

// Button kinds.
const (
	BtnReply = "QUICK_REPLY"
	BtnURL   = "URL"
	BtnCode  = "COPY_CODE"
)

// TplButton is one button. A reply button's payload is what comes back on the webhook; a URL button
// takes the {link} slot as its suffix; a copy-code button takes {code}.
type TplButton struct {
	Kind, Text, Payload string
}

// TplDef is one template before its line copies are made.
type TplDef struct {
	Key      string // coco_<Key>[_<lines>]
	Category string
	Head     string // before the product lines
	Lines    bool   // has product lines ({item1}..)
	Tail     string // after the product lines
	Buttons  []TplButton
}

var (
	btnConfirm = TplButton{BtnReply, "تأكيد الطلب", "confirm"}
	btnCancel  = TplButton{BtnReply, "إلغاء الطلب", "cancel"}
	btnPay     = TplButton{Kind: BtnURL, Text: "ادفع دلوقتي"}
	btnTrack   = TplButton{Kind: BtnURL, Text: "تابع طلبك"}
	btnStore   = TplButton{Kind: BtnURL, Text: "زور المتجر"}
	btnCart    = TplButton{Kind: BtnURL, Text: "كمّل طلبك"}
	btnCopy    = TplButton{Kind: BtnCode, Text: "انسخ الكود"}
)

const hello = "أهلًا يا {name} " + wave + "\n"

// Templates is the fixed set, in the order of an order's life (template keys are also outbox kinds).
var Templates = []TplDef{
	{Key: "order_confirm", Category: CatUtility, Lines: true,
		Head:    hello + "طلبك من {store} وصلنا.\nرقم الطلب: *{order}*\n\n*المنتجات:*",
		Tail:    "الشحن: {shipping}\nالإجمالي: *{total}*\nالدفع: عند الاستلام\nالعنوان: {address}\n\nأكّد الطلب من الزرار تحت علشان نبدأ نجهّزه.",
		Buttons: []TplButton{btnConfirm, btnCancel}},
	{Key: "order_confirm_pay", Category: CatUtility, Lines: true,
		Head:    hello + "طلبك من {store} وصلنا.\nرقم الطلب: *{order}*\n\n*المنتجات:*",
		Tail:    "الشحن: {shipping}\nالإجمالي: *{total}*\nالمطلوب دلوقتي: *{due}*، والباقي عند الاستلام\nآخر ميعاد للدفع: {deadline}\nالعنوان: {address}\n\nأول ما المبلغ يوصل، طلبك هيتأكد لوحده.",
		Buttons: []TplButton{btnPay, btnCancel}},
	{Key: "confirm_reminder", Category: CatUtility,
		Head:    hello + "طلبك رقم *{order}* من {store} لسه مستني تأكيدك.\n\nالإجمالي: *{total}*\nآخر ميعاد للتأكيد: {deadline}\n\nأكّد من الزرار تحت علشان نبدأ نجهّزه.",
		Buttons: []TplButton{btnConfirm, btnCancel}},
	{Key: "confirm_reminder_code", Category: CatMarketing,
		Head:    hello + "طلبك رقم *{order}* من {store} لسه مستني تأكيدك.\n\nالإجمالي: *{total}*\nآخر ميعاد للتأكيد: {deadline}\n\nأكّد دلوقتي وخد *{discount}* بالكود *{code}* على طلبك الجاي.",
		Buttons: []TplButton{btnConfirm, btnCopy, btnCancel}},
	// The same two without the deadline line (the merchant's choice).
	{Key: "confirm_reminder_short", Category: CatUtility,
		Head:    hello + "طلبك رقم *{order}* من {store} لسه مستني تأكيدك.\n\nالإجمالي: *{total}*\n\nأكّد من الزرار تحت علشان نبدأ نجهّزه.",
		Buttons: []TplButton{btnConfirm, btnCancel}},
	{Key: "confirm_reminder_code_short", Category: CatMarketing,
		Head:    hello + "طلبك رقم *{order}* من {store} لسه مستني تأكيدك.\n\nالإجمالي: *{total}*\n\nأكّد دلوقتي وخد *{discount}* بالكود *{code}* على طلبك الجاي.",
		Buttons: []TplButton{btnConfirm, btnCopy, btnCancel}},
	{Key: "payment_reminder", Category: CatUtility,
		Head:    hello + "بنفكّرك بطلبك رقم *{order}* من {store}.\n\nالمطلوب: *{due}*\nآخر ميعاد: {deadline}\n\nأول ما المبلغ يوصل، طلبك هيتأكد لوحده.",
		Buttons: []TplButton{btnPay, btnCancel}},
	{Key: "payment_reminder_code", Category: CatMarketing,
		Head:    hello + "بنفكّرك بطلبك رقم *{order}* من {store}.\n\nالمطلوب: *{due}*\nآخر ميعاد: {deadline}\n\nادفع دلوقتي وخد *{discount}* بالكود *{code}*.",
		Buttons: []TplButton{btnPay, btnCopy, btnCancel}},
	{Key: "order_confirmed", Category: CatUtility,
		Head:    "تمام، طلبك رقم *{order}* من {store} اتأكد.\n\nالإجمالي: *{total}*\n\nهنبعتلك أول ما يتشحن، وتقدر تتابعه من الزرار تحت.",
		Buttons: []TplButton{btnTrack}},
	{Key: "payment_received", Category: CatUtility,
		Head:    "وصلنا *{paid}*، وطلبك رقم *{order}* من {store} اتأكد.\n\nالباقي عند الاستلام: *{rest}*\n\nهنبعتلك أول ما يتشحن.",
		Buttons: []TplButton{btnTrack}},
	{Key: "order_cancelled", Category: CatUtility,
		Head:    "طلبك رقم *{order}* من {store} اتلغى.\n\nلو لغيته بالغلط، تقدر تطلب تاني في أي وقت.",
		Buttons: []TplButton{btnStore}},
	{Key: "order_shipped", Category: CatUtility,
		Head:    hello + "طلبك رقم *{order}* من {store} اتشحن.\n\nشركة الشحن: {carrier}\nرقم الشحنة: *{tracking}*\nالمطلوب عند الاستلام: *{rest}*\n\nالمندوب هيكلمك قبل ما يوصل.",
		Buttons: []TplButton{btnTrack}},
	{Key: "order_delivered", Category: CatUtility,
		Head:    "طلبك رقم *{order}* من {store} وصلك.\n\nشكرًا إنك اشتريت مننا، ويارب يعجبك.",
		Buttons: []TplButton{btnStore}},
	{Key: "cart_reminder_1", Category: CatMarketing, Lines: true,
		Head:    hello + "اخترت منتجات من {store} وما كمّلتش الطلب.\n\n*في السلة:*",
		Tail:    "السلة محفوظة، وتقدر تكمّل من الزرار تحت.",
		Buttons: []TplButton{btnCart}},
	{Key: "cart_reminder_2", Category: CatMarketing, Lines: true,
		Head:    hello + "سلتك في {store} لسه محفوظة.\n\n*في السلة:*",
		Tail:    "كمّل طلبك وخد *{discount}* بالكود *{code}*.",
		Buttons: []TplButton{btnCart, btnCopy}},
	{Key: "cart_reminder_3", Category: CatMarketing, Lines: true,
		Head:    hello + "آخر تذكير بسلتك في {store}.\n\n*في السلة:*",
		Tail:    "الكميات ممكن تخلص، وكود *{discount}* (*{code}*) لسه شغال.",
		Buttons: []TplButton{btnCart, btnCopy}},
}

// CodeTemplate is the authentication template (Meta writes its text; CoCo sets only the button).
const CodeTemplate = "coco_customer_code"

// Examples Meta reviews each slot with.
var slotExamples = map[string]string{
	"name": "أحمد", "store": "متجر نور", "order": "OR-10234", "shipping": "50 ج.م", "total": "700 ج.م",
	"address": "12 شارع التحرير، الدقي، الجيزة", "due": "150 ج.م", "paid": "150 ج.م", "rest": "550 ج.م",
	"deadline": "الخميس 10 ديسمبر، 8 مساءً", "carrier": "بوسطة", "tracking": "BS-558201",
	"discount": "خصم 10%", "code": "NOOR10", "link": "k7Qm2x",
}

var slotRe = regexp.MustCompile(`\{([a-z0-9]+)\}`)

// TplCopy is one template as created on Meta: its name, Meta body, and its slots in {{n}} order.
type TplCopy struct {
	Name, Category, Body string
	Slots                []string
	Buttons              []TplButton
	Key                  string
	Lines                int
}

// Copies expands the definitions into every template created on a number (line copies included).
func Copies() []TplCopy {
	out := []TplCopy{}
	for _, d := range Templates {
		if !d.Lines {
			out = append(out, build(d, 0))
			continue
		}
		for n := 1; n <= MaxLines; n++ {
			out = append(out, build(d, n))
		}
	}
	return out
}

// TemplateName is the Meta name of a key with n product lines (0: none).
func TemplateName(key string, lines int) string {
	if lines == 0 {
		return "coco_" + key
	}
	return fmt.Sprintf("coco_%s_%d", key, lines)
}

func build(d TplDef, lines int) TplCopy {
	text := d.Head
	if d.Lines {
		for i := 1; i <= lines; i++ {
			text += fmt.Sprintf("\n{item%d}", i)
		}
		text += "\n\n" + d.Tail
	}
	c := TplCopy{Name: TemplateName(d.Key, lines), Category: d.Category, Buttons: d.Buttons, Key: d.Key, Lines: lines}
	index := map[string]int{}
	c.Body = slotRe.ReplaceAllStringFunc(text, func(m string) string {
		slot := m[1 : len(m)-1]
		if _, ok := index[slot]; !ok {
			c.Slots = append(c.Slots, slot)
			index[slot] = len(c.Slots)
		}
		return fmt.Sprintf("{{%d}}", index[slot])
	})
	return c
}

func example(slot string) string {
	if strings.HasPrefix(slot, "item") {
		return "منتج " + strings.TrimPrefix(slot, "item") + " × 1 — 100 ج.م"
	}
	return slotExamples[slot]
}

// CreateBody is the Graph body that creates the template on a WhatsApp Business Account; base is
// CoCo's address (https://cocoorders.com) for link buttons.
func (c TplCopy) CreateBody(base string) map[string]any {
	ex := make([]string, len(c.Slots))
	for i, s := range c.Slots {
		ex[i] = example(s)
	}
	buttons := []map[string]any{}
	for _, b := range c.Buttons {
		switch b.Kind {
		case BtnReply:
			buttons = append(buttons, map[string]any{"type": BtnReply, "text": b.Text})
		case BtnURL:
			buttons = append(buttons, map[string]any{"type": BtnURL, "text": b.Text, "url": base + "/m/{{1}}", "example": []string{base + "/m/" + slotExamples["link"]}})
		case BtnCode:
			buttons = append(buttons, map[string]any{"type": BtnCode, "example": slotExamples["code"]})
		}
	}
	return map[string]any{
		"name": c.Name, "language": "ar", "category": c.Category,
		"components": []map[string]any{
			{"type": "BODY", "text": c.Body, "example": map[string]any{"body_text": [][]string{ex}}},
			{"type": "BUTTONS", "buttons": buttons},
		},
	}
}

// CodeCreateBody is the authentication template: Meta's fixed text with a copy-code button.
func CodeCreateBody() map[string]any {
	return map[string]any{
		"name": CodeTemplate, "language": "ar", "category": CatAuth,
		"components": []map[string]any{
			{"type": "BODY", "add_security_recommendation": true},
			{"type": "FOOTER", "code_expiration_minutes": 10},
			{"type": "BUTTONS", "buttons": []map[string]any{{"type": "OTP", "otp_type": "COPY_CODE"}}},
		},
	}
}

// SendComponents fills a template for one message: values by slot name, plus the link token and the
// code for the buttons. A missing value is an error (Meta refuses empty parameters).
func (c TplCopy) SendComponents(values map[string]string) ([]map[string]any, error) {
	params := []map[string]string{}
	for _, s := range c.Slots {
		v := strings.TrimSpace(values[s])
		if v == "" {
			return nil, fmt.Errorf("قيمة ناقصة في رسالة واتساب: %s", s)
		}
		params = append(params, map[string]string{"type": "text", "text": v})
	}
	comps := []map[string]any{{"type": "body", "parameters": params}}
	for i, b := range c.Buttons {
		idx := fmt.Sprint(i)
		switch b.Kind {
		case BtnReply:
			comps = append(comps, map[string]any{"type": "button", "sub_type": "quick_reply", "index": idx,
				"parameters": []map[string]string{{"type": "payload", "payload": b.Payload}}})
		case BtnURL:
			if values["link"] == "" {
				return nil, fmt.Errorf("قيمة ناقصة في رسالة واتساب: link")
			}
			comps = append(comps, map[string]any{"type": "button", "sub_type": "url", "index": idx,
				"parameters": []map[string]string{{"type": "text", "text": values["link"]}}})
		case BtnCode:
			comps = append(comps, map[string]any{"type": "button", "sub_type": "copy_code", "index": idx,
				"parameters": []map[string]string{{"type": "coupon_code", "coupon_code": values["code"]}}})
		}
	}
	return comps, nil
}

// FindCopy returns the copy for a key and a number of product lines (clamped to 1..MaxLines).
func FindCopy(key string, lines int) (TplCopy, bool) {
	for _, d := range Templates {
		if d.Key != key {
			continue
		}
		if !d.Lines {
			return build(d, 0), true
		}
		lines = max(1, min(lines, MaxLines))
		return build(d, lines), true
	}
	return TplCopy{}, false
}

// ItemLines writes the product lines for a message: one per item up to MaxLines; with more, the last
// line counts the rest.
func ItemLines(items []string) []string {
	if len(items) <= MaxLines {
		return items
	}
	out := append([]string{}, items[:MaxLines-1]...)
	return append(out, fmt.Sprintf("و %d منتجات أخرى", len(items)-(MaxLines-1)))
}

// FillText is the message as the customer reads it (the dashboard's message log, and the free text
// sent inside the customer's 24 hours): the body with its values, and the link of a link button.
func (c TplCopy) FillText(values map[string]string) string {
	text := c.Body
	for i, s := range c.Slots {
		text = strings.ReplaceAll(text, fmt.Sprintf("{{%d}}", i+1), values[s])
	}
	return text
}
