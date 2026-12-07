package auth

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"koko/services/api/internal/platform/testdb"
)

// A new password makes every sign-in issued before it stale, and a sign-in after it works.
func TestPasswordChangeEndsOlderSignIns(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	s := NewPGStore(pool)
	suffix := uuid.NewString()[:8]
	u, err := s.RegisterTenantAndOwner(ctx, "متجر "+suffix, "store-"+suffix, "المالك", "", "owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	before := time.Now().Add(-time.Minute).Unix()
	if old, err := s.SignedInBefore(ctx, u.TenantID, u.ID, before); err != nil || old {
		t.Fatalf("no change yet, got stale=%v err=%v", old, err)
	}
	if err := s.SetPassword(ctx, u.TenantID, u.ID, "new-hash"); err != nil {
		t.Fatal(err)
	}
	if old, err := s.SignedInBefore(ctx, u.TenantID, u.ID, before); err != nil || !old {
		t.Fatalf("a sign-in before the change must be stale, got %v err=%v", old, err)
	}
	if old, err := s.SignedInBefore(ctx, u.TenantID, u.ID, time.Now().Add(time.Minute).Unix()); err != nil || old {
		t.Fatalf("a sign-in after the change must work, got stale=%v err=%v", old, err)
	}
}
