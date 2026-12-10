package metachannels

import (
	"fmt"
	"regexp"
	"strings"
	"unicode/utf8"
)

// The merchant's own wording of a fixed message (owner 2026-12-08). It keeps the message's buttons,
// category and values; the merchant writes only the text, with the values the message has ({name},
// {order}...) and, in a message with products, {items} where the products line goes. It is created
// on Meta as its own template and used only once approved and chosen (wa_messages.own).

// ItemsSlot marks where the products go in a message that has them.
const ItemsSlot = "items"

// ownMaxRunes keeps the text under Meta's 1024 characters once the products are added.
const ownMaxRunes = 600

var anySlotRe = regexp.MustCompile(`\{([^{}]*)\}`)

func baseDef(key string) (TplDef, bool) {
	for _, d := range Templates {
		if d.Key == key {
			return d, true
		}
	}
	return TplDef{}, false
}

// OwnSlots are the values a merchant may use in a message's own wording, in their first-use order.
func OwnSlots(key string) []string {
	d, ok := baseDef(key)
	if !ok {
		return nil
	}
	seen := map[string]bool{}
	out := []string{}
	add := func(s string) {
		if !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	for _, m := range slotRe.FindAllStringSubmatch(d.Head, -1) {
		add(m[1])
	}
	if d.Lines {
		add(ItemsSlot)
	}
	for _, m := range slotRe.FindAllStringSubmatch(d.Tail, -1) {
		add(m[1])
	}
	return out
}

// ValidateOwn returns the first problem of a merchant's wording, or "".
func ValidateOwn(key, body string) string {
	d, ok := baseDef(key)
	if !ok {
		return "رسالة غير معروفة."
	}
	body = strings.TrimSpace(body)
	switch {
	case body == "":
		return "اكتب نص الرسالة."
	case utf8.RuneCountInString(body) > ownMaxRunes:
		return fmt.Sprintf("نص الرسالة أطول من %d حرفًا.", ownMaxRunes)
	case strings.Contains(body, "\n\n\n"):
		return "لا يُسمح بأكثر من سطر فارغ واحد متتالٍ."
	case strings.Contains(body, "{{") || strings.Contains(body, "}}"):
		return "استخدم القيم من الأزرار فوق النص فقط."
	}
	allowed := map[string]bool{}
	for _, s := range OwnSlots(key) {
		allowed[s] = true
	}
	items := 0
	for _, m := range anySlotRe.FindAllStringSubmatch(body, -1) {
		if !allowed[m[1]] {
			return "قيمة غير متاحة في هذه الرسالة: {" + m[1] + "}"
		}
		if m[1] == ItemsSlot {
			items++
		}
	}
	if d.Lines && items != 1 {
		return "ضع {items} مرة واحدة في مكان قائمة المنتجات."
	}
	// Meta refuses a template whose text starts or ends with a value.
	if strings.HasPrefix(body, "{") || strings.HasSuffix(body, "}") {
		return "لا يبدأ النص بقيمة ولا ينتهي بها؛ أضف كلمة قبلها أو بعدها."
	}
	return ""
}

// ownDef is the merchant's wording as a template definition: the base message's buttons and
// category, named coco_m_<key>_v<version>.
func ownDef(key, body string, version int) (TplDef, bool) {
	d, ok := baseDef(key)
	if !ok {
		return TplDef{}, false
	}
	return TplDef{Key: fmt.Sprintf("m_%s_v%d", key, version), Category: d.Category, Buttons: d.Buttons, Lines: d.Lines, Head: strings.TrimSpace(body)}, true
}

// ownCopies are the Meta templates of a wording: one, or none for an unknown key.
func ownCopies(key, body string, version int) []TplCopy {
	if c, ok := ownCopy(key, body, version); ok {
		return []TplCopy{c}
	}
	return nil
}

// ownCopy is the wording's template.
func ownCopy(key, body string, version int) (TplCopy, bool) {
	d, ok := ownDef(key, body, version)
	if !ok {
		return TplCopy{}, false
	}
	return build(d), true
}

// ownPrefix names every template of a key's wordings, whatever the version.
func ownPrefix(key string) string { return "coco_m_" + key + "_v" }
