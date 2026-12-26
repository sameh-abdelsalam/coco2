package orders

import (
	"encoding/json"
	"testing"
	"time"

	"coco/services/api/internal/platform/money"
)

func TestMessagePieces(t *testing.T) {
	items := itemTexts([]OrderItem{{Name: "قميص كتان", Variant: "أبيض / L", Quantity: 2, UnitPrice: money.FromEGP(150)}})
	if len(items) != 1 || items[0] != "قميص كتان (أبيض / L) × 2" {
		t.Errorf("items: %q", items)
	}
	if FirstName("  أحمد علي ") != "أحمد" || shippingText(0) != "مجاني" {
		t.Error("first name or free shipping")
	}
	o := FullOrder{CustomerGovernorate: "القاهرة", CustomerArea: " مدينة نصر "}
	if got := addressText(o); got != "القاهرة، مدينة نصر" {
		t.Errorf("address: %q", got)
	}
}

func TestWATimeAndQuiet(t *testing.T) {
	cairo := time.FixedZone("EET", 2*60*60)
	if got := waTime(time.Date(2026, 12, 10, 18, 5, 0, 0, time.UTC), cairo); got != "الخميس 10/12، 8:05 م" {
		t.Errorf("waTime: %q", got)
	}
	if got := waTime(time.Date(2026, 12, 10, 22, 0, 0, 0, time.UTC), cairo); got != "الجمعة 11/12، 12:00 ص" {
		t.Errorf("midnight: %q", got)
	}
	q := QuietHours{Enabled: true, From: 23, To: 9}
	if !q.Quiet(23) || !q.Quiet(3) || q.Quiet(9) || q.Quiet(15) {
		t.Error("quiet hours across midnight")
	}
	if (QuietHours{From: 23, To: 9}).Quiet(3) {
		t.Error("quiet hours turned off")
	}
	if !(WAMessages{}).QuietOrDefault().Quiet(3) {
		t.Error("a store that never chose is quiet at night")
	}
	var old, off QuietHours
	if json.Unmarshal([]byte(`{"from":23,"to":9}`), &old) != nil || !old.Enabled {
		t.Error("quiet hours saved before the switch existed read as on")
	}
	if json.Unmarshal([]byte(`{"enabled":false,"from":23,"to":9}`), &off) != nil || off.Enabled {
		t.Error("quiet hours turned off read as off")
	}
}

func TestWAMessagesValidate(t *testing.T) {
	ok := WAMessages{Off: []string{"order_shipped"}, ConfirmReminder: ConfirmReminder{Count: 2, AfterHours: 2}, NotPaid: "cancel", Quiet: &QuietHours{Enabled: true, From: 23, To: 9}}
	if msg := ok.Validate(); msg != "" {
		t.Fatalf("valid refused: %s", msg)
	}
	for _, bad := range []WAMessages{
		{Off: []string{"order_confirm"}},
		{ConfirmReminder: ConfirmReminder{Count: 3, AfterHours: 2}},
		{ConfirmReminder: ConfirmReminder{Count: 1, AfterHours: 0.1}},
		{ConfirmReminder: ConfirmReminder{Count: 1, AfterHours: 24, At: new(24)}},
		{NotPaid: "later"},
		{Quiet: &QuietHours{From: 24}},
	} {
		if bad.Validate() == "" {
			t.Errorf("accepted %+v", bad)
		}
	}
}
