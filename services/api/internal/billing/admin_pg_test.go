package billing

import (
	"context"
	"koko/services/api/internal/platform/money"
	"strings"
	"testing"

	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/testdb"
)

// The panel sees a paid store across row security with its owner and last payment, finds it by
// search, and a stopped store's team can no longer use the dashboard.
func TestPlatformPanel(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	as := auth.NewPGStore(pool)
	u, err := as.RegisterTenantAndOwner(ctx, "متجر "+suffix, "store-"+suffix, "المالك", "Owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, 5)
	pid, amount, _, _, err := s.Start(ctx, u.TenantID, u.ID, "card", "01000000000")
	if err != nil || amount < 1 {
		t.Fatal(err, amount)
	}
	if err := s.MarkPaid(ctx, u.TenantID, pid, money.Piasters(amount)*100, "777", "Credit & Debit Card"); err != nil {
		t.Fatal(err)
	}
	list, total, err := s.Stores(ctx, "paid", suffix, 1)
	if err != nil || total != 1 || len(list) != 1 {
		t.Fatalf("stores: %v %d %d", err, total, len(list))
	}
	if r := list[0]; !r.Subscribed || !strings.EqualFold(r.OwnerEmail, "owner-"+suffix+"@example.com") || r.LastAmount == nil || r.Status != "active" {
		t.Fatalf("row: %+v", r)
	}
	pays, _, err := s.Payments(ctx, "paid", suffix, 1)
	if err != nil || len(pays) != 1 || pays[0].EasyKashRef != "777" {
		t.Fatalf("payments: %v %+v", err, pays)
	}
	if o, err := s.Overview(ctx); err != nil || o.Stores < 1 || o.PaidTotal < money.Piasters(amount)*100 {
		t.Fatalf("overview: %v %+v", err, o)
	}
	if err := s.SetStoreStatus(ctx, u.TenantID, "suspended"); err != nil {
		t.Fatal(err)
	}
	if _, err := as.PermissionsOf(ctx, u.TenantID, u.ID); err != auth.ErrStoreSuspended {
		t.Fatalf("suspended store still signs in: %v", err)
	}
	if f, err := as.FindUserByEmail(ctx, "owner-"+suffix+"@example.com"); err != nil || !f.Suspended {
		t.Fatalf("login sees suspension: %v %+v", err, f)
	}
	if err := s.SetStoreStatus(ctx, u.TenantID, "active"); err != nil {
		t.Fatal(err)
	}
	if _, err := as.PermissionsOf(ctx, u.TenantID, u.ID); err != nil {
		t.Fatalf("restarted store: %v", err)
	}
}
