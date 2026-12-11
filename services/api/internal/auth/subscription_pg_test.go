package auth

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/platform/testdb"
)

// A new store opens with the free week, ending at the start of its 7th day in Cairo; once the
// subscription ends only the subscription page and the account answer (owner 2026-12-11).
func TestSubscriptionEndedLocksTheDashboard(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	s := NewPGStore(pool)
	suffix := uuid.NewString()[:8]
	u, err := s.RegisterTenantAndOwner(ctx, "متجر "+suffix, "lock-"+suffix, "المالك", "", "lock-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	var until time.Time
	if err := pool.QueryRow(ctx, `SELECT paid_until FROM tenants WHERE id = $1`, u.TenantID).Scan(&until); err != nil {
		t.Fatal(err)
	}
	cairo, _ := time.LoadLocation("Africa/Cairo")
	day1 := time.Now().In(cairo)
	want := time.Date(day1.Year(), day1.Month(), day1.Day()+6, 0, 0, 0, 0, cairo)
	if !until.Equal(want) {
		t.Fatalf("free week ends %v, want %v", until.In(cairo), want)
	}
	if _, err := s.PermissionsOf(ctx, u.TenantID, u.ID); err != nil {
		t.Fatalf("in the free week: %v", err)
	}
	if got, trial, suspended, err := s.SubscriptionOf(ctx, u.TenantID); err != nil || !trial || suspended || got == nil || !got.Equal(until) {
		t.Fatalf("SubscriptionOf: %v %v %v %v", got, trial, suspended, err)
	}
	if _, err := pool.Exec(ctx, `UPDATE tenants SET paid_until = NOW() - INTERVAL '1 minute' WHERE id = $1`, u.TenantID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.PermissionsOf(ctx, u.TenantID, u.ID); !errors.Is(err, ErrSubscriptionEnded) {
		t.Fatalf("after the end: %v", err)
	}
	for path, open := range map[string]bool{"/api/v1/admin/subscription": true, "/api/v1/admin/subscription/pay": true, "/api/v1/auth/me": true,
		"/api/v1/admin/orders": false, "/api/v1/admin/settings": false, "/api/v1/admin/subscription/../orders": false} {
		if openRoute(path) != open {
			t.Fatalf("%s open = %v", path, !open)
		}
	}
}
