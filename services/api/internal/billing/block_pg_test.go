package billing

import (
	"context"
	"errors"
	"testing"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
)

// Blocking closes the store and bans its owner's phone, email and devices; unblocking lifts both
// (owner 2026-12-11). A blocked store is deleted 30 days after the block.
func TestBlockAndUnblock(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	u := lockStore(t, pool)
	as := auth.NewPGStore(pool)
	device := "device-" + u.TenantID.String()
	if err := as.SeeDevice(ctx, u.TenantID, device); err != nil {
		t.Fatal(err)
	}
	var phone, email string
	if err := pool.QueryRow(ctx, `SELECT COALESCE(phone, ''), email::text FROM users WHERE id = $1`, u.ID).Scan(&phone, &email); err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, DefaultPrice)
	if err := s.Block(ctx, u.TenantID); err != nil {
		t.Fatal(err)
	}
	if _, err := as.PermissionsOf(ctx, u.TenantID, u.ID); !errors.Is(err, auth.ErrStoreSuspended) {
		t.Fatalf("blocked dashboard: %v", err)
	}
	for _, c := range []struct{ phone, email, device string }{{"", email, ""}, {"", "", device}} {
		if banned, err := as.Banned(ctx, c.phone, c.email, []string{c.device}); err != nil || !banned {
			t.Fatalf("not banned %+v: %v", c, err)
		}
	}
	// The plain stop/restart switch must not revive a blocked store behind its bans.
	if err := s.SetStoreStatus(ctx, u.TenantID, "active"); !errors.Is(err, ErrStoreBlocked) {
		t.Fatalf("restarting a blocked store: %v", err)
	}
	var status string
	if err := pool.QueryRow(ctx, `SELECT status FROM tenants WHERE id = $1`, u.TenantID).Scan(&status); err != nil || status != "blocked" {
		t.Fatalf("blocked store changed by the switch: %q %v", status, err)
	}
	// Blocking again must not restart the 30 days to deletion.
	if _, err := pool.Exec(ctx, `UPDATE tenants SET blocked_at = NOW() - INTERVAL '10 days' WHERE id = $1`, u.TenantID); err != nil {
		t.Fatal(err)
	}
	if err := s.Block(ctx, u.TenantID); err != nil {
		t.Fatal(err)
	}
	var days float64
	if err := pool.QueryRow(ctx, `SELECT EXTRACT(EPOCH FROM NOW() - blocked_at) / 86400 FROM tenants WHERE id = $1`, u.TenantID).Scan(&days); err != nil || days < 9 {
		t.Fatalf("re-block moved blocked_at: %.1f days %v", days, err)
	}
	if err := s.Unblock(ctx, u.TenantID); err != nil {
		t.Fatal(err)
	}
	if banned, _ := as.Banned(ctx, phone, email, []string{device}); banned {
		t.Fatal("still banned after unblock")
	}
	if _, err := as.PermissionsOf(ctx, u.TenantID, u.ID); err != nil {
		t.Fatalf("unblocked dashboard: %v", err)
	}
	// Blocked 31 days ago: deleted even with time left on the subscription.
	if err := s.Block(ctx, u.TenantID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE tenants SET blocked_at = NOW() - INTERVAL '31 days', paid_until = NOW() + INTERVAL '1 year' WHERE id = $1`, u.TenantID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.PurgeStores(ctx, nil); err != nil {
		t.Fatal(err)
	}
	var n int
	_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM tenants WHERE id = $1`, u.TenantID).Scan(&n)
	if n != 0 {
		t.Fatal("blocked store not deleted after 30 days")
	}
	if banned, _ := as.Banned(ctx, "", email, nil); !banned {
		t.Fatal("ban lost with the deleted store")
	}
}
