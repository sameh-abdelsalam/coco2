package metachannels

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestStateRoundTripAndTamper(t *testing.T) {
	h := &Handler{cfg: Config{ServerSecret: "s3cret"}}
	tid := uuid.New()
	now := time.Now()
	st := h.makeState(tid, "pages", now)
	got, kind, err := h.readState(st, now)
	if err != nil || got != tid || kind != "pages" {
		t.Fatalf("round trip: %v %v %v", got, kind, err)
	}
	// Every kind connectURL hands out must come back (ads was refused: every ads connect ended in 403).
	for _, k := range []string{"whatsapp", "ads"} {
		if _, kind, err := h.readState(h.makeState(tid, k, now), now); err != nil || kind != k {
			t.Fatalf("kind %s: %v %v", k, kind, err)
		}
	}
	other := uuid.New().String() + st[36:]
	if _, _, err := h.readState(other, now); err == nil {
		t.Fatal("a state moved to another store must fail")
	}
	if _, _, err := h.readState(st, now.Add(stateTTL+time.Second)); err == nil {
		t.Fatal("an old state must fail")
	}
	if _, _, err := (&Handler{cfg: Config{ServerSecret: "other"}}).readState(st, now); err == nil {
		t.Fatal("a state signed with another secret must fail")
	}
}

func TestCanReply(t *testing.T) {
	now := time.Now()
	in := now.Add(-23 * time.Hour)
	out := now.Add(-25 * time.Hour)
	if canReply("whatsapp", nil, now) || !canReply("whatsapp", &in, now) || canReply("whatsapp", &out, now) {
		t.Fatal("WhatsApp reply window is the 24 hours after the customer's last message")
	}
	week := now.Add(-6 * 24 * time.Hour)
	late := now.Add(-8 * 24 * time.Hour)
	if !canReply("messenger", &week, now) || canReply("instagram", &late, now) {
		t.Fatal("Messenger and Instagram allow a person's reply for 7 days")
	}
	if needsHumanAgent("messenger", &in, now) || !needsHumanAgent("instagram", &week, now) || needsHumanAgent("whatsapp", &week, now) {
		t.Fatal("HUMAN_AGENT tag is for Messenger and Instagram past 24 hours only")
	}
}
