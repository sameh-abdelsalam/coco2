package billing

import (
	"coco/services/api/internal/platform/money"
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
)

// The panel sees a paid store across row security with its owner and last payment, finds it by
// search, and a stopped store's team can no longer use the dashboard.
func TestPlatformPanel(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	as := auth.NewPGStore(pool)
	phone := fmt.Sprintf("015%08d", time.Now().UnixNano()%1e8)
	u, err := as.RegisterTenantAndOwner(ctx, "متجر "+suffix, "store-"+suffix, "المالك", phone, "Owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, 5)
	// A new store is on its free trial: in its own tab, not among the subscribed.
	for tab, want := range map[string]int{"trial": 1, "paid": 0, "unpaid": 0} {
		if _, n, err := s.Stores(ctx, tab, suffix, 1); err != nil || n != want {
			t.Fatalf("%s tab during the trial: %d, want %d (%v)", tab, n, want, err)
		}
	}
	if o, err := s.Overview(ctx); err != nil || o.Trials < 1 {
		t.Fatalf("overview trials: %+v %v", o, err)
	}
	pid, amount, _, _, err := s.Start(ctx, u.TenantID, u.ID, "9m", "card", "01000000000")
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
	if f, err := as.FindUserByPhone(ctx, phone); err != nil || !f.Suspended {
		t.Fatalf("login sees suspension: %v %+v", err, f)
	}
	if err := s.SetStoreStatus(ctx, u.TenantID, "active"); err != nil {
		t.Fatal(err)
	}
	if _, err := as.PermissionsOf(ctx, u.TenantID, u.ID); err != nil {
		t.Fatalf("restarted store: %v", err)
	}
}

// Activating from the panel grants the plan's months and records the 0 ج.م payment together;
// an unknown store grants nothing.
func TestActivateGrantsAndRecords(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "act-"+suffix, "المالك", "", "act-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, 5)
	if _, err := s.Activate(ctx, uuid.New(), "3m"); err != ErrNoStore {
		t.Fatalf("unknown store: %v", err)
	}
	// Warnings about the old end go once the plan runs (owner 2026-12-14); other notices stay.
	if _, err := pool.Exec(ctx, `INSERT INTO notifications (tenant_id, kind, title, link) VALUES ($1, 'billing', 'انتهى الاشتراك', '/settings/subscription'),
		($1, 'store_order', 'طلب جديد', '/orders')`, u.TenantID); err != nil {
		t.Fatal(err)
	}
	// A card payment whose notice was lost, after which support turns the store on by hand.
	card, _, _, _, err := s.Start(ctx, u.TenantID, u.ID, "9m", "card", "01000000000")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE subscription_payments SET created_at = NOW() - INTERVAL '11 minutes' WHERE id = $1`, card); err != nil {
		t.Fatal(err)
	}
	until, err := s.Activate(ctx, u.TenantID, "3m")
	if id, err := s.NextToAsk(ctx, u.TenantID); err != nil || id != uuid.Nil {
		t.Fatalf("the payment would give its months a second time: %v %v", id, err)
	}
	if err != nil || until == nil || until.Before(time.Now().AddDate(0, 2, 0)) {
		t.Fatalf("activate: %v %v", until, err)
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM subscription_payments WHERE tenant_id = $1 AND method = 'platform' AND status = 'paid' AND amount_piasters = 0`, u.TenantID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("activation records: %d %v", n, err)
	}
	var billing, other int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FILTER (WHERE kind = 'billing'), COUNT(*) FILTER (WHERE kind <> 'billing') FROM notifications WHERE tenant_id = $1`, u.TenantID).Scan(&billing, &other); err != nil || billing != 0 || other != 1 {
		t.Fatalf("notices after activation: billing %d other %d %v", billing, other, err)
	}
}
