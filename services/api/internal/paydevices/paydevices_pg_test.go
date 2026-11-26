package paydevices

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/testdb"
)

// A phone's key acts as the user who registered it, keeps working (no expiry), and stops at once
// when the owner revokes it; a tampered key or another store's id never passes.
func TestDeviceKeyLifecycle(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "store-"+suffix, "المالك", "owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool)

	d, key, err := s.Register(ctx, u.TenantID, u.ID, "Pixel 8")
	if err != nil || !strings.HasPrefix(key, "kd1."+u.TenantID.String()+"."+d.ID.String()+".") {
		t.Fatalf("register: %v %q", err, key)
	}
	c, err := s.VerifyDevice(ctx, key)
	if err != nil || c.UserID != u.ID.String() || c.TenantID != u.TenantID.String() || c.Role != "owner" || c.DeviceID != d.ID.String() {
		t.Fatalf("verify: %+v %v", c, err)
	}
	if _, err := s.VerifyDevice(ctx, key[:len(key)-2]+"xx"); !errors.Is(err, auth.ErrDeviceRevoked) {
		t.Fatalf("tampered key passed: %v", err)
	}
	other := strings.Replace(key, u.TenantID.String(), uuid.NewString(), 1)
	if _, err := s.VerifyDevice(ctx, other); !errors.Is(err, auth.ErrDeviceRevoked) {
		t.Fatalf("key with another store passed: %v", err)
	}
	list, err := s.List(ctx, u.TenantID)
	if err != nil || len(list) != 1 || list[0].Name != "Pixel 8" || list[0].LastSeenAt == nil {
		t.Fatalf("list: %+v %v", list, err)
	}
	if ok, err := s.Revoke(ctx, u.TenantID, d.ID); !ok || err != nil {
		t.Fatalf("revoke: %v %v", ok, err)
	}
	if _, err := s.VerifyDevice(ctx, key); !errors.Is(err, auth.ErrDeviceRevoked) {
		t.Fatalf("revoked key passed: %v", err)
	}
}
