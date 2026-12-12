package storefront

import (
	"encoding/json"
	"testing"
)

// A partial setting is completed to three messages and a wait; a wrong one is refused per field.
func TestRecoverySettingsNormalize(t *testing.T) {
	var part RecoverySettings
	if err := json.Unmarshal([]byte(`{"enabled":true,"messages":[{"enabled":true,"delayMinutes":40},{"enabled":true,"delayMinutes":300,"couponId":"c1"}]}`), &part); err != nil {
		t.Fatal(err)
	}
	n := part.Normalize()
	if !n.Enabled || len(n.Messages) != 3 || n.Messages[0].DelayMinutes != 40 || n.Messages[1].CouponID != "c1" || n.Messages[2].Enabled || n.AbandonAfterMinutes != 15 {
		t.Fatalf("normalized: %+v", n)
	}
	if f := n.Validate(); len(f) != 0 {
		t.Fatalf("valid setting refused: %v", f)
	}
	bad := DefaultRecoverySettings()
	bad.AbandonAfterMinutes = 1
	bad.Messages[1].Enabled = true
	bad.Messages[1].DelayMinutes = 10
	bad.MinCartValue = -1
	f := bad.Validate()
	for _, k := range []string{"abandonAfterMinutes", "messages.1.delayMinutes", "minCartValue"} {
		if f[k] == "" {
			t.Fatalf("missing error %s in %v", k, f)
		}
	}
	// One message by default: each cart message is a paid Meta marketing message.
	if d := DefaultRecoverySettings(); !d.Messages[0].Enabled || d.Messages[1].Enabled || d.Messages[2].Enabled || d.MinCartValue != 0 {
		t.Fatalf("defaults: %+v", d)
	}
	if cartTemplate(0, false) != "cart_reminder_1" || cartTemplate(0, true) != "cart_reminder_2" || cartTemplate(2, true) != "cart_reminder_3" {
		t.Fatal("cart templates")
	}
}

func TestQuietHoursAndScore(t *testing.T) {
	q := QuietHours{Enabled: true, From: 23, To: 9}
	for h, want := range map[int]bool{23: true, 2: true, 8: true, 9: false, 15: false} {
		if q.quiet(h) != want {
			t.Fatalf("quiet(%d) = %v", h, !want)
		}
	}
	if cartScore(400000, 100, "payment") != 100 || cartScore(0, 0, "cart") != 0 {
		t.Fatal("score bounds")
	}
	if (Attribution{Fbclid: "x"}).Platform() != "meta" || (Attribution{Source: "TikTok"}).Platform() != "tiktok" || (Attribution{}).Platform() != "" {
		t.Fatal("platform from attribution")
	}
}

func TestRecoverySettingsPartialJSONKeepsSafeDefaults(t *testing.T) {
	var part RecoverySettings
	if err := json.Unmarshal([]byte(`{"enabled":true}`), &part); err != nil {
		t.Fatal(err)
	}
	if !part.QuietHours.Enabled || part.WeeklyLimit != 3 {
		t.Fatalf("partial setting lost its safe defaults: %+v", part)
	}
	var explicit RecoverySettings
	if err := json.Unmarshal([]byte(`{"enabled":true,"weeklyLimit":0,"quietHours":{"enabled":false,"from":0,"to":0}}`), &explicit); err != nil {
		t.Fatal(err)
	}
	if explicit.QuietHours.Enabled || explicit.WeeklyLimit != 0 {
		t.Fatalf("explicit off/unlimited overwritten: %+v", explicit)
	}
}
