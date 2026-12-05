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
	if canReply(nil, now) || !canReply(&in, now) || canReply(&out, now) {
		t.Fatal("reply window is the 24 hours after the customer's last message")
	}
}
