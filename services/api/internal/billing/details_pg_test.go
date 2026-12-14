package billing

import (
	"context"
	"errors"
	"testing"
	"time"

	"coco/services/api/internal/platform/testdb"
)

// The platform panel reads a store whole: its team, payments, and the log of what happened to it.
func TestStoreDetails(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	u := lockStore(t, pool)
	s := NewStore(pool, DefaultPrice)
	if err := s.MarkPaid(ctx, u.TenantID, addPayment(t, pool, u.TenantID, "pending"), 100, "ref", "card"); err != nil {
		t.Fatal(err)
	}
	if err := s.LogAction(ctx, u.TenantID, "blocked", "", "admin@example.com"); err != nil {
		t.Fatal(err)
	}
	d, err := s.Details(ctx, u.TenantID)
	if err != nil {
		t.Fatal(err)
	}
	if len(d.Team) != 1 || d.Team[0].Role != "owner" || len(d.Payments) != 1 || d.Payments[0].Status != "paid" || d.PeriodKind != "paid" {
		t.Fatalf("details: %+v", d)
	}
	if len(d.Log) != 2 || d.Log[0].Action != "blocked" || d.Log[1].Action != "paid" {
		t.Fatalf("log: %+v", d.Log)
	}
}

// Every writer of the end date says what the period is (owner 2026-12-14): a trial never cuts a
// running paid plan, is given once it ended, and a hand plan after it reads as manual.
func TestPeriodKind(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	u := lockStore(t, pool)
	s := NewStore(pool, DefaultPrice)
	kind := func() (k string) {
		_ = pool.QueryRow(ctx, `SELECT period_kind FROM tenants WHERE id = $1`, u.TenantID).Scan(&k)
		return k
	}
	if err := s.MarkPaid(ctx, u.TenantID, addPayment(t, pool, u.TenantID, "pending"), 100, "ref", "card"); err != nil || kind() != "paid" {
		t.Fatalf("paid: %v %s", err, kind())
	}
	if _, err := s.GiveTrial(ctx, u.TenantID, 7*24*time.Hour); !errors.Is(err, ErrPlanRunning) {
		t.Fatalf("trial over a running plan: %v", err)
	}
	if _, err := pool.Exec(ctx, `UPDATE tenants SET paid_until = NOW() - INTERVAL '1 day' WHERE id = $1`, u.TenantID); err != nil {
		t.Fatal(err)
	}
	if until, err := s.GiveTrial(ctx, u.TenantID, 5*time.Minute); err != nil || kind() != "trial" || until.Before(time.Now()) {
		t.Fatalf("trial after the end: %v %s", err, kind())
	}
	if _, err := s.Activate(ctx, u.TenantID, "3m"); err != nil || kind() != "manual" {
		t.Fatalf("hand plan: %v %s", err, kind())
	}
}
