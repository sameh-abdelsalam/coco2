package whatsapp

import (
	"testing"
	"time"

	"koko/services/api/internal/orders"
)

func TestConfirmationRepliesAndExpiry(t *testing.T) {
	now := time.Now().UTC()
	trusted := 90
	rules := ConfirmationRules{
		WhatsAppEnabled: true,
		AutoSend:        true,
		ReplyHours:      24,
		AutoCancelHours: 48,
		TrustedRate:     &trusted,
	}

	// 1. Trusted customer auto-confirmed
	o1 := orders.WithDerived(orders.FullOrder{ID: "o1", DeliveryStatus: "new", Total: 300, DeliverySuccessRate: 95})
	StartConfirmation(&o1, true, rules, now)
	if o1.StatusView != "confirmed_auto" {
		t.Fatalf("expected confirmed_auto for trusted customer, got %s", o1.StatusView)
	}

	// 2. Normal customer -> waiting_reply -> confirm reply
	o2 := orders.WithDerived(orders.FullOrder{ID: "o2", DeliveryStatus: "new", Total: 300, DeliverySuccessRate: 70})
	StartConfirmation(&o2, true, rules, now)
	if o2.Confirmation == nil || o2.Confirmation.State != "waiting_reply" {
		t.Fatalf("expected waiting_reply, got %+v", o2.Confirmation)
	}
	CustomerReply(&o2, "confirm", "", rules)
	if o2.StatusView != "confirmed_auto" {
		t.Fatalf("expected confirmed_auto after reply, got %s", o2.StatusView)
	}

	// 3. Cancel reply -> cancelled_auto
	o3 := orders.WithDerived(orders.FullOrder{ID: "o3", DeliveryStatus: "new", Total: 300, DeliverySuccessRate: 70})
	StartConfirmation(&o3, true, rules, now)
	CustomerReply(&o3, "cancel", "", rules)
	if o3.StatusView != "cancelled_auto" {
		t.Fatalf("expected cancelled_auto, got %s", o3.StatusView)
	}

	// 4. No reply -> confirmation_failed after 24h -> cancelled_auto after 48h
	o4 := orders.WithDerived(orders.FullOrder{ID: "o4", DeliveryStatus: "new", Total: 300, DeliverySuccessRate: 70})
	StartConfirmation(&o4, true, rules, now)
	ExpireConfirmations([]*orders.FullOrder{&o4}, rules, now.Add(25*time.Hour))
	if o4.StatusView != "confirmation_failed" {
		t.Fatalf("expected confirmation_failed, got %s", o4.StatusView)
	}
	ExpireConfirmations([]*orders.FullOrder{&o4}, rules, now.Add(49*time.Hour))
	if o4.StatusView != "cancelled_auto" {
		t.Fatalf("expected cancelled_auto after 48h, got %s", o4.StatusView)
	}
}
