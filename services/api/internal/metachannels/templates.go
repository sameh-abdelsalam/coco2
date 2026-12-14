package metachannels

import (
	"fmt"
	"regexp"
	"strings"
)

// The fixed WhatsApp templates every store gets on its official number (plan PLAN_wa_messages,
// owner 2026-12-08): light Egyptian copy, the waving hand next to the name in greetings. One template
// per message (owner 2026-12-10): the products sit in one {items} slot on one line (Meta allows no
// line break inside a value, and refuses a template with many values for its length: subcode
// 2388293). Slots are named here ({name}) and become Meta's {{n}} in order of first use. Every link
// button opens CoCo's message link https://<base>/m/<token> (orders.MessageLink), which sends the
// customer wherever the store uses.

// ItemsShown is how many products a message names; more end with "و N منتجات أخرى".
const ItemsShown = 3

const wave = "\U0001F44B"

// Template categories as Meta names them.
const (
	CatUtility   = "UTILITY"
	CatMarketing = "MARKETING"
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

// TplDef is one template as written here.
type TplDef struct {
	Key      string // coco_<Key>
	Title    string // the message's name on the dashboard and in notices
	Category string
	Head     string // before the products (they follow on the same line)
	Lines    bool   // has the products ({items})
	Tail     string // after the products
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
	{Key: "order_confirm", Title: "طلب التأكيد (الدفع عند الاستلام)", Category: CatUtility, Lines: true,
		Head:    hello + "طلبك من {store} وصلنا.\nرقم الطلب: *{order}*\n\n*المنتجات:*",
		Tail:    "الشحن: {shipping}\nالإجمالي: *{total}*\nالدفع: عند الاستلام\nالعنوان: {address}\n\nأكّد الطلب من الزرار تحت علشان نبدأ نجهّزه.",
		Buttons: []TplButton{btnConfirm, btnCancel}},
	{Key: "order_confirm_pay", Title: "طلب التأكيد مع الدفع المقدم", Category: CatUtility, Lines: true,
		Head:    hello + "طلبك من {store} وصلنا.\nرقم الطلب: *{order}*\n\n*المنتجات:*",
		Tail:    "الشحن: {shipping}\nالإجمالي: *{total}*\nالمطلوب دلوقتي: *{due}*، والباقي عند الاستلام\nآخر ميعاد للدفع: {deadline}\nالعنوان: {address}\n\nأول ما المبلغ يوصل، طلبك هيتأكد لوحده.",
		Buttons: []TplButton{btnPay, btnCancel}},
	{Key: "confirm_reminder", Title: "تذكير التأكيد", Category: CatUtility,
		Head:    hello + "طلبك رقم *{order}* من {store} لسه مستني تأكيدك.\n\nالإجمالي: *{total}*\nآخر ميعاد للتأكيد: {deadline}\n\nأكّد من الزرار تحت علشان نبدأ نجهّزه.",
		Buttons: []TplButton{btnConfirm, btnCancel}},
	{Key: "confirm_reminder_code", Title: "تذكير التأكيد مع كود خصم", Category: CatMarketing,
		Head:    hello + "طلبك رقم *{order}* من {store} لسه مستني تأكيدك.\n\nالإجمالي: *{total}*\nآخر ميعاد للتأكيد: {deadline}\n\nأكّد دلوقتي وخد *{discount}* بالكود *{code}* على طلبك الجاي.",
		Buttons: []TplButton{btnConfirm, btnCancel, btnCopy}},
	// The same two without the deadline line (the merchant's choice).
	{Key: "confirm_reminder_short", Title: "تذكير التأكيد بدون الموعد", Category: CatUtility,
		Head:    hello + "طلبك رقم *{order}* من {store} لسه مستني تأكيدك.\n\nالإجمالي: *{total}*\n\nأكّد من الزرار تحت علشان نبدأ نجهّزه.",
		Buttons: []TplButton{btnConfirm, btnCancel}},
	{Key: "confirm_reminder_code_short", Title: "تذكير التأكيد مع كود بدون الموعد", Category: CatMarketing,
		Head:    hello + "طلبك رقم *{order}* من {store} لسه مستني تأكيدك.\n\nالإجمالي: *{total}*\n\nأكّد دلوقتي وخد *{discount}* بالكود *{code}* على طلبك الجاي.",
		Buttons: []TplButton{btnConfirm, btnCancel, btnCopy}},
	{Key: "payment_reminder", Title: "تذكير الدفع", Category: CatUtility,
		Head:    hello + "بنفكّرك بطلبك رقم *{order}* من {store}.\n\nالمطلوب: *{due}*\nآخر ميعاد: {deadline}\n\nأول ما المبلغ يوصل، طلبك هيتأكد لوحده.",
		Buttons: []TplButton{btnPay, btnCancel}},
	{Key: "payment_reminder_code", Title: "تذكير الدفع مع كود خصم", Category: CatMarketing,
		Head:    hello + "بنفكّرك بطلبك رقم *{order}* من {store}.\n\nالمطلوب: *{due}*\nآخر ميعاد: {deadline}\n\nادفع دلوقتي وخد *{discount}* بالكود *{code}*، وانسخه من الزرار تحت.",
		Buttons: []TplButton{btnPay, btnCopy, btnCancel}},
	{Key: "order_confirmed", Title: "تأكيد الطلب للعميل", Category: CatUtility,
		Head:    "تمام، طلبك رقم *{order}* من {store} اتأكد.\n\nالإجمالي: *{total}*\n\nهنبعتلك أول ما يتشحن، وتقدر تتابعه من الزرار تحت.",
		Buttons: []TplButton{btnTrack}},
	{Key: "payment_received", Title: "وصول المبلغ", Category: CatUtility,
		Head:    "وصلنا *{paid}*، وطلبك رقم *{order}* من {store} اتأكد.\n\nالباقي عند الاستلام: *{rest}*\n\nهنبعتلك أول ما يتشحن.",
		Buttons: []TplButton{btnTrack}},
	{Key: "order_cancelled", Title: "إلغاء الطلب", Category: CatUtility,
		Head:    "طلبك رقم *{order}* من {store} اتلغى.\n\nلو لغيته بالغلط، تقدر تطلب تاني في أي وقت.",
		Buttons: []TplButton{btnStore}},
	{Key: "order_shipped", Title: "شحن الطلب", Category: CatUtility,
		Head:    hello + "طلبك رقم *{order}* من {store} اتشحن.\n\nشركة الشحن: {carrier}\nرقم الشحنة: *{tracking}*\nالمطلوب عند الاستلام: *{rest}*\n\nالمندوب هيكلمك قبل ما يوصل.",
		Buttons: []TplButton{btnTrack}},
	{Key: "order_delivered", Title: "تسليم الطلب", Category: CatUtility,
		Head:    "طلبك رقم *{order}* من {store} وصلك.\n\nشكرًا إنك اشتريت مننا، ويارب يعجبك.",
		Buttons: []TplButton{btnStore}},
	{Key: "cart_reminder_1", Title: "تذكير السلة", Category: CatMarketing, Lines: true,
		Head:    hello + "اخترت منتجات من {store} وما كمّلتش الطلب.\n\n*في السلة:*",
		Tail:    "السلة محفوظة، وتقدر تكمّل من الزرار تحت.",
		Buttons: []TplButton{btnCart}},
	{Key: "cart_reminder_2", Title: "تذكير السلة مع كود خصم", Category: CatMarketing, Lines: true,
		Head:    hello + "سلتك في {store} لسه محفوظة.\n\n*في السلة:*",
		Tail:    "كمّل طلبك وخد *{discount}* بالكود *{code}*، وانسخه من الزرار تحت.",
		Buttons: []TplButton{btnCart, btnCopy}},
	{Key: "cart_reminder_3", Title: "آخر تذكير بالسلة", Category: CatMarketing, Lines: true,
		Head:    hello + "آخر تذكير بسلتك في {store}.\n\n*في السلة:*",
		Tail:    "الكميات ممكن تخلص، وكود *{discount}* (*{code}*) لسه شغال.",
		Buttons: []TplButton{btnCart, btnCopy}},
}

// Examples Meta reviews each slot with.
var slotExamples = map[string]string{
	"name": "أحمد", "store": "متجر نور", "order": "OR-10234", "shipping": "50 ج.م", "total": "700 ج.م",
	"address": "12 شارع التحرير، الدقي، الجيزة", "due": "150 ج.م", "paid": "150 ج.م", "rest": "550 ج.م",
	"deadline": "الخميس 10 ديسمبر، 8 مساءً", "carrier": "بوسطة", "tracking": "BS-558201",
	"discount": "خصم 10%", "code": "NOOR10", "link": "k7Qm2x",
	ItemsSlot: "تيشيرت أبيض × 2 • بنطلون جينز × 1 • شنطة جلد × 1 و 2 منتجات أخرى",
}

var slotRe = regexp.MustCompile(`\{([a-z0-9]+)\}`)

// TplCopy is one template as created on Meta: its name, Meta body, and its slots in {{n}} order.
type TplCopy struct {
	Name, Category, Body string
	Slots                []string
	Buttons              []TplButton
	Key                  string
	Items                bool // has the {items} slot
}

// Copies is every template created on a number, one per message.
func Copies() []TplCopy {
	out := make([]TplCopy, 0, len(Templates))
	for _, d := range Templates {
		out = append(out, build(d))
	}
	return out
}

// build writes a definition as Meta's body. A fixed message gets " {items}" after its head; the
// merchant's own wording already holds {items} where it wants it.
func build(d TplDef) TplCopy {
	text := d.Head
	if d.Lines {
		if !strings.Contains(text, "{"+ItemsSlot+"}") {
			text += " {" + ItemsSlot + "}"
		}
		if d.Tail != "" {
			text += "\n\n" + d.Tail
		}
	}
	c := TplCopy{Name: "coco_" + d.Key, Category: d.Category, Buttons: d.Buttons, Key: d.Key, Items: d.Lines}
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

func example(slot string) string { return slotExamples[slot] }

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

var valueSpace = regexp.MustCompile(`\s+`)

// cleanValue makes a value Meta accepts inside a template parameter: no line breaks, tabs or
// long runs of spaces (an address or a product name typed over two lines was refused whole,
// and the confirmation never reached the customer).
func cleanValue(v string) string { return strings.TrimSpace(valueSpace.ReplaceAllString(v, " ")) }

// SendComponents fills a template for one message: values by slot name, plus the link token and the
// code for the buttons. A missing value is an error (Meta refuses empty parameters).
func (c TplCopy) SendComponents(values map[string]string) ([]map[string]any, error) {
	params := []map[string]string{}
	for _, s := range c.Slots {
		v := cleanValue(values[s])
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
			if strings.TrimSpace(values["code"]) == "" {
				return nil, fmt.Errorf("قيمة ناقصة في رسالة واتساب: code")
			}
			comps = append(comps, map[string]any{"type": "button", "sub_type": "copy_code", "index": idx,
				"parameters": []map[string]string{{"type": "coupon_code", "coupon_code": values["code"]}}})
		}
	}
	return comps, nil
}

// FindCopy returns the template of a key.
func FindCopy(key string) (TplCopy, bool) {
	for _, d := range Templates {
		if d.Key == key {
			return build(d), true
		}
	}
	return TplCopy{}, false
}

// ItemsText is the {items} value: the first ItemsShown products joined by " • ", then how many more.
// Meta refuses line breaks, tabs and more than four spaces in a row inside a value.
func ItemsText(items []string) string {
	shown := items[:min(len(items), ItemsShown)]
	text := strings.Join(shown, " • ")
	switch rest := len(items) - len(shown); {
	case rest == 1:
		text += " ومنتج آخر"
	case rest > 1:
		text += fmt.Sprintf(" و %d منتجات أخرى", rest)
	}
	return text
}

// FillText is the message as the customer reads it (the dashboard's message log, and the free text
// sent inside the customer's 24 hours): the body with its values, and the link of a link button.
var fillRe = regexp.MustCompile(`\{\{(\d+)\}\}`)

func (c TplCopy) FillText(values map[string]string) string {
	// One pass: a value that itself contains {{2}} (a customer name, a product) must stay
	// literal, not be filled with another slot's value on a later pass.
	return fillRe.ReplaceAllStringFunc(c.Body, func(m string) string {
		n := 0
		for _, r := range m[2 : len(m)-2] {
			n = n*10 + int(r-'0')
		}
		if n < 1 || n > len(c.Slots) {
			return m
		}
		return values[c.Slots[n-1]]
	})
}
