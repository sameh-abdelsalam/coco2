package storefront

import (
	"encoding/json"
	"testing"
)

// A setting saved by the first version (first, second, sendCoupon) is read as messages, and a
// complete setting always has three messages and a wait.
func TestRecoverySettingsNormalize(t *testing.T) {
	var old RecoverySettings
	if err := json.Unmarshal([]byte(`{"enabled":true,"first":{"delayMinutes":40,"text":"أ {link}"},"second":{"delayMinutes":300,"text":""},"sendCoupon":true,"couponId":"c1"}`), &old); err != nil {
		t.Fatal(err)
	}
	n := old.Normalize()
	if !n.Enabled || len(n.Messages) != 3 || n.Messages[0].DelayMinutes != 40 || !n.Messages[1].Enabled || n.Messages[1].CouponID != "c1" || n.Messages[2].Enabled {
		t.Fatalf("normalized: %+v", n)
	}
	if n.AbandonAfterMinutes != 15 || n.First != nil || n.CouponID != "" {
		t.Fatalf("defaults and old fields: %+v", n)
	}
	if f := n.Validate(); len(f) != 0 {
		t.Fatalf("valid setting refused: %v", f)
	}
	bad := DefaultRecoverySettings()
	bad.AbandonAfterMinutes = 1
	bad.Messages[1].DelayMinutes = 10
	bad.Messages[0].Text = "بدون رابط"
	f := bad.Validate()
	for _, k := range []string{"abandonAfterMinutes", "messages.1.delayMinutes", "messages.0.text"} {
		if f[k] == "" {
			t.Fatalf("missing error %s in %v", k, f)
		}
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
