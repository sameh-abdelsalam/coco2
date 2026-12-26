package settings

import (
	"encoding/json"
	"fmt"
	"math"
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
		if json.Unmarshal(v, &n) != nil || math.IsNaN(n) || n < rg.min || n > rg.max || n != math.Trunc(n) && key != "sendResultHours" {
			return fmt.Sprintf("«%s» يجب أن يكون رقمًا من %g إلى %g.", rg.label, rg.min, rg.max)
		}
	}
	return ""
}

// badChoice refuses an unknown orderFlow.platformRisky (customers.RateWithPlatform reads it), so a
// typo never saves as a rule that silently only warns.
func badChoice(section string, raw json.RawMessage) string {
	if section != "orderFlow" || len(raw) == 0 || string(raw) == "null" {
		return ""
	}
	var f struct {
		PlatformRisky *string `json:"platformRisky"`
	}
	if json.Unmarshal(raw, &f) != nil {
		// A non-string value (a number, an object) is a wrong rule, not a missing one.
		return "قاعدة العميل الخطر على المنصة غير صالحة."
	}
	if f.PlatformRisky == nil {
		return ""
	}
	switch *f.PlatformRisky {
	case "", "warn", "critical", "block":
		return ""
	}
	return "قاعدة العميل الخطر على المنصة غير صالحة."
}
