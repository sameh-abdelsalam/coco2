package billing

import (
	"coco/services/api/internal/platform/money"
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
)

// Only the newest payment keeps the page waiting, and an older unpaid payment never keeps anything
// waiting; but EasyKash is asked about every open payment once a minute at most, so paying an older
// code after opening a newer one still counts when its callback never arrived.
func TestWaitingNewestOnly(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "wait-"+suffix, "المالك", "", "w-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, 5)
	old, _, _, _, err := s.Start(ctx, u.TenantID, u.ID, "9m", "card", "01000000000")
	if err != nil {
		t.Fatal(err)
	}
	newest, amount, _, _, err := s.Start(ctx, u.TenantID, u.ID, "9m", "fawry", "01000000000")
	if err != nil {
		t.Fatal(err)
	}
	st, err := s.Status(ctx, u.TenantID)
	if err != nil || st.Waiting == nil || st.Waiting.Method != "fawry" || st.Waiting.ExpiresAt.Sub(st.Waiting.CreatedAt) != CashWindow {
		t.Fatalf("waiting: %v %+v", err, st.Waiting)
	}
	for i, want := range []uuid.UUID{newest, old, uuid.Nil} { // the older one too, and none again within a minute
		if id, err := s.NextToAsk(ctx, u.TenantID); err != nil || id != want {
			t.Fatalf("payment %d to ask about: %v %v, want %v", i, err, id, want)
		}
	}
	if err := s.MarkPaid(ctx, u.TenantID, newest, money.Piasters(amount)*100, "1", "Cash Through Fawry"); err != nil {
		t.Fatal(err)
	}
	if st, _ := s.Status(ctx, u.TenantID); st.Waiting != nil || !st.Active {
		t.Fatalf("after paying: %+v", st)
	}
	h, err := s.History(ctx, u.TenantID)
	if err != nil || len(h) != 2 || h[0].Status != "paid" || h[1].ID != old || h[1].Status != "pending" {
		t.Fatalf("history: %v %+v", err, h)
	}
}

// A store opens at most MaxPaysPerHour payments in an hour; the next is refused.
func TestPaysPerHour(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "cap-"+suffix, "المالك", "", "c-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, 5)
	var last uuid.UUID
	for i := 0; i < MaxPaysPerHour; i++ {
		if last, _, _, _, err = s.Start(ctx, u.TenantID, u.ID, "9m", "fawry", "01000000000"); err != nil {
			t.Fatalf("payment %d: %v", i+1, err)
		}
	}
	if _, _, _, _, err := s.Start(ctx, u.TenantID, u.ID, "9m", "aman", "01000000000"); !errors.Is(err, ErrTooManyPays) {
		t.Fatalf("payment over the limit: %v", err)
	}
	// One whose page never opened leaves no code to wait for and no count; money paid on it still counts.
	if err := s.NotOpened(ctx, u.TenantID, last); err != nil {
		t.Fatal(err)
	}
	if h, err := s.History(ctx, u.TenantID); err != nil || len(h) != MaxPaysPerHour-1 {
		t.Fatalf("a payment never opened is listed: %v %d", err, len(h))
	}
	if _, _, _, _, err := s.Start(ctx, u.TenantID, u.ID, "9m", "aman", "01000000000"); err != nil {
		t.Fatalf("after a payment never opened: %v", err)
	}
	if err := s.MarkPaid(ctx, u.TenantID, last, 500, "1", "Cash Through Fawry"); err != nil {
		t.Fatal(err)
	}
	if h, _ := s.History(ctx, u.TenantID); len(h) != MaxPaysPerHour+1 {
		t.Fatalf("money on a payment never opened was lost: %d", len(h))
	}
	if err := s.MarkPaid(ctx, u.TenantID, uuid.New(), 500, "2", "Cash Through Fawry"); !errors.Is(err, errNoPayment) {
		t.Fatalf("money for no payment passed in silence: %v", err)
	}
}

// A card payment waits 10 minutes, a Fawry code 3 hours: an abandoned card page stops waiting and
// the Fawry code opened before it shows again; once the store pays, nothing older keeps it waiting.
func TestWindowPerMethod(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "win-"+suffix, "المالك", "", "win-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, 5)
	fawry, amount, _, _, err := s.Start(ctx, u.TenantID, u.ID, "9m", "fawry", "01000000000")
	if err != nil {
		t.Fatal(err)
	}
	card, _, _, _, err := s.Start(ctx, u.TenantID, u.ID, "9m", "card", "01000000000")
	if err != nil {
		t.Fatal(err)
	}
	if st, _ := s.Status(ctx, u.TenantID); st.Waiting == nil || st.Waiting.Method != "card" || st.Waiting.ExpiresAt.Sub(st.Waiting.CreatedAt) != InstantWindow {
		t.Fatalf("card waiting: %+v", st.Waiting)
	}
	if _, err := pool.Exec(ctx, `UPDATE subscription_payments SET created_at = NOW() - INTERVAL '11 minutes' WHERE id = $1`, card); err != nil {
		t.Fatal(err)
	}
	if st, _ := s.Status(ctx, u.TenantID); st.Waiting == nil || st.Waiting.Method != "fawry" {
		t.Fatalf("fawry should show again: %+v", st.Waiting)
	}
	// Its window is over, but a card paid while our server was down is still asked about, after the open ones.
	for i, want := range []uuid.UUID{fawry, card, uuid.Nil} {
		if id, err := s.NextToAsk(ctx, u.TenantID); err != nil || id != want {
			t.Fatalf("payment %d to ask about: %v %v, want %v", i, err, id, want)
		}
	}
	h, _ := s.History(ctx, u.TenantID)
	for _, r := range h {
		if r.ID == card && r.Status != "expired" {
			t.Fatalf("card after 10 minutes: %s", r.Status)
		}
	}
	if err := s.MarkPaid(ctx, u.TenantID, card, money.Piasters(amount)*100, "1", "Card"); err != nil {
		t.Fatal(err)
	}
	if st, _ := s.Status(ctx, u.TenantID); st.Waiting != nil || !st.Active {
		t.Fatalf("after paying, the older Fawry code must not keep the page waiting: %+v", st.Waiting)
	}
	_ = fawry
}
