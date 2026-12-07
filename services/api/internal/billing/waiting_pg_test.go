package billing

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/testdb"
)

// Only the newest payment keeps the page waiting; EasyKash is asked about it once a minute at most;
// an older unpaid payment never keeps anything waiting, and the log names it.
func TestWaitingNewestOnly(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "wait-"+suffix, "المالك", "w-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, 5)
	old, _, _, _, err := s.Start(ctx, u.TenantID, u.ID, "card", "01000000000")
	if err != nil {
		t.Fatal(err)
	}
	newest, amount, _, _, err := s.Start(ctx, u.TenantID, u.ID, "fawry", "01000000000")
	if err != nil {
		t.Fatal(err)
	}
	st, err := s.Status(ctx, u.TenantID)
	if err != nil || st.Waiting == nil || st.Waiting.Method != "fawry" || st.Waiting.ExpiresAt.Sub(st.Waiting.CreatedAt) != PayWindow {
		t.Fatalf("waiting: %v %+v", err, st.Waiting)
	}
	if ids, err := s.Pending(ctx, u.TenantID); err != nil || len(ids) != 1 || ids[0] != newest {
		t.Fatalf("first check: %v %v", err, ids)
	}
	if ids, _ := s.Pending(ctx, u.TenantID); len(ids) != 0 {
		t.Fatalf("checked again within a minute: %v", ids)
	}
	if err := s.MarkPaid(ctx, u.TenantID, newest, float64(amount), "1", "Cash Through Fawry"); err != nil {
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
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "cap-"+suffix, "المالك", "c-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, 5)
	for i := 0; i < MaxPaysPerHour; i++ {
		if _, _, _, _, err := s.Start(ctx, u.TenantID, u.ID, "fawry", "01000000000"); err != nil {
			t.Fatalf("payment %d: %v", i+1, err)
		}
	}
	if _, _, _, _, err := s.Start(ctx, u.TenantID, u.ID, "aman", "01000000000"); !errors.Is(err, ErrTooManyPays) {
		t.Fatalf("payment over the limit: %v", err)
	}
}
