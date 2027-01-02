package settings

import (
	"encoding/json"
	"fmt"
	"math"
	"slices"
)

// numberRange is a setting the database turns into a number (customer_rating, the stock alert,
// the WhatsApp worker). A value it cannot read would fail every customer list, order step and
// checkout of the store, so the save refuses it here.
type numberRange struct {
	min, max float64
	label    string // the field's name on the settings page
}

var numberSettings = map[string]map[string]numberRange{
	"confirmation": {
		"trustedRate":     {0, 100, "نسبة الثقة"},
		"replyHours":      {1, 720, "مهلة رد العميل بالساعات"},
		"autoCancelHours": {0, 720, "مهلة الإلغاء التلقائي بالساعات"},
		"callAbove":       {0, 1000000, "قيمة الطلب الكبير"},
		"sendResultHours": {0, 720, "مهلة نتيجة إرسال الرسالة"},
		"replyAt":         {0, 23, "ساعة التنبيه بعدم الرد"},
		"autoCancelAt":    {0, 23, "ساعة الإلغاء التلقائي"},
	},
	"orderFlow": {
		"autoBlockRefusals":      {0, 100, "عدد الرفض للحظر التلقائي"},
		"goodRate":               {0, 100, "نسبة العميل الجيد"},
		"criticalRefusals30d":    {0, 100, "رفض خلال 30 يوم للخطر الشديد"},
		"minDeliveredForTrusted": {0, 1000, "أقل طلبات مستلمة للثقة"},
		"rateWindowOrders":       {1, 1000, "عدد الطلبات المحسوبة"},
		"rateWindowMonths":       {1, 120, "مدة الطلبات المحسوبة"},
		"lowStockAt":             {0, 1000000, "تنبيه المخزون"},
		"returnWindowDays":       {0, 3650, "مدة المرتجع"},
		"reviewHours":            {1, 72, "مدة المراجعة"},
	},
}

// badNumber returns the message for the first number setting that is not a number in its range,
// or "" when all are fine (a setting left out is fine).
func badNumber(section string, raw json.RawMessage) string {
	keys := numberSettings[section]
	if len(keys) == 0 || len(raw) == 0 || string(raw) == "null" {
		return ""
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(raw, &fields) != nil {
		return "بيانات الإعدادات غير صالحة."
	}
	for key, rg := range keys {
		v, ok := fields[key]
		if !ok || string(v) == "null" {
			continue
		}
		var n float64
		if json.Unmarshal(v, &n) != nil || math.IsNaN(n) || n < rg.min || n > rg.max || n != math.Trunc(n) && key != "sendResultHours" && key != "callAbove" {
			return fmt.Sprintf("«%s» يجب أن يكون رقمًا من %g إلى %g.", rg.label, rg.min, rg.max)
		}
	}
	return ""
}

// choices are the settings with a fixed list of answers: a typo never saves as a rule that silently
// does something else, and a value of another type would fail every order step that reads it.
var choices = map[string]map[string][]string{
	"confirmation": {"bigOrders": callRules, "riskyCustomers": callRules, "numberAge": {"old", "new"}},
	"orderFlow":    {"platformRisky": {"warn", "critical", "block"}},
	"tracking":     {"purchaseAt": {"ordered", "confirmed", "delivered"}},
}

var callRules = []string{"whatsapp_call", "call", "whatsapp"}

// switches are the on/off settings the order steps and the ads read.
var switches = map[string][]string{
	"confirmation": {"whatsappEnabled", "autoSend"},
	"orderFlow":    {"reviewOn", "reviewDuplicates", "reviewFlood"},
	"tracking":     {"serverSide", "confirmedOrders", "onlinePaidOrders", "deliveredOrders"},
}

// badChoice returns the message for the first choice or switch with a value it cannot have, or "".
func badChoice(section string, raw json.RawMessage) string {
	if len(raw) == 0 || string(raw) == "null" {
		return ""
	}
	var fields map[string]any
	if json.Unmarshal(raw, &fields) != nil {
		return "بيانات الإعدادات غير صالحة."
	}
	for key, allowed := range choices[section] {
		if v := fields[key]; v != nil && v != "" {
			if s, ok := v.(string); !ok || !slices.Contains(allowed, s) {
				return "اختيار غير معروف في الإعدادات (" + key + ")."
			}
		}
	}
	for _, key := range switches[section] {
		if v := fields[key]; v != nil {
			if _, ok := v.(bool); !ok {
				return "اختيار غير معروف في الإعدادات (" + key + ")."
			}
		}
	}
	return ""
}
