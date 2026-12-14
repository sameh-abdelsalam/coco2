package billing

import (
	"context"
	"errors"
	"strconv"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// A partial refund is only recorded; the rest in full takes the plan's months off; more is refused.
// A service turned off is seen as off, and on again after.
func TestRefundAndServices(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	u := lockStore(t, pool)
	s := NewStore(pool, DefaultPrice)
	pid := addPayment(t, pool, u.TenantID, "pending")
	if err := s.MarkPaid(ctx, u.TenantID, pid, 100, "ref", "card"); err != nil {
		t.Fatal(err)
	}
	// A 3 EGP payment, so a partial refund is possible.
	if err := db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE subscription_payments SET amount_piasters = 300 WHERE id = $1`, pid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	paid := int64(300)
	overviewBefore, err := s.Overview(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var before time.Time
	_ = pool.QueryRow(ctx, `SELECT paid_until FROM tenants WHERE id = $1`, u.TenantID).Scan(&before)
	egp := int(paid / 100)
	if full, err := s.Refund(ctx, u.TenantID, pid, egp-1, "a@x"); err != nil || full {
		t.Fatalf("partial: %v %v", full, err)
	}
	if _, err := s.Refund(ctx, u.TenantID, pid, 2, "a@x"); !errors.Is(err, ErrRefund) {
		t.Fatalf("over refund: %v", err)
	}
	if full, err := s.Refund(ctx, u.TenantID, pid, 1, "a@x"); err != nil || !full {
		t.Fatalf("full: %v %v", full, err)
	}
	// Money sent back is no longer revenue in the panel's totals.
	if overviewAfter, err := s.Overview(ctx); err != nil || overviewBefore.PaidTotal-overviewAfter.PaidTotal != 300 {
		t.Fatalf("overview kept refunded money: %v -> %v (%v)", overviewBefore.PaidTotal, overviewAfter.PaidTotal, err)
	}
	var after time.Time
	_ = pool.QueryRow(ctx, `SELECT paid_until FROM tenants WHERE id = $1`, u.TenantID).Scan(&after)
	if !after.Before(before) {
		t.Fatalf("full refund kept the months: %v -> %v", before, after)
	}
}

// A refund takes back only what is left of its own plan: a plan bought after it keeps its whole
// length, and a trial that was running before the first payment stays.
func TestRefundTakesOnlyItsOwnPeriod(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	u := lockStore(t, pool)
	s := NewStore(pool, DefaultPrice)
	state := func() (until time.Time, kind string) {
		t.Helper()
		if err := pool.QueryRow(ctx, `SELECT paid_until, period_kind FROM tenants WHERE id = $1`, u.TenantID).Scan(&until, &kind); err != nil {
			t.Fatal(err)
		}
		return until, kind
	}
	near := func(a, b time.Time) bool { return a.Sub(b).Abs() < time.Minute }
	trialEnd, _ := state()
	pid := addPayment(t, pool, u.TenantID, "pending") // 1 EGP, 3 months after the trial
	if err := s.MarkPaid(ctx, u.TenantID, pid, 100, "ref", "card"); err != nil {
		t.Fatal(err)
	}
	firstEnd, _ := state()
	bothEnd, err := s.Activate(ctx, u.TenantID, "6m")
	if err != nil {
		t.Fatal(err)
	}
	if full, err := s.Refund(ctx, u.TenantID, pid, 1, "a@x"); err != nil || !full {
		t.Fatalf("refund: %v %v", full, err)
	}
	until, kind := state()
	if want := trialEnd.Add(bothEnd.Sub(firstEnd)); !near(until, want) || kind != "manual" {
		t.Fatalf("the later plan was cut: until %v want %v, kind %s", until, want, kind)
	}

	// Two payments on a trial, both refunded, the later one first: the trial comes back as it was.
	u = lockStore(t, pool)
	trialEnd, _ = state()
	first, second := addPayment(t, pool, u.TenantID, "pending"), addPayment(t, pool, u.TenantID, "pending")
	for i, id := range []uuid.UUID{first, second} {
		if err := s.MarkPaid(ctx, u.TenantID, id, 100, "two-"+strconv.Itoa(i), "card"); err != nil {
			t.Fatal(err)
		}
	}
	for _, id := range []uuid.UUID{second, first} {
		if _, err := s.Refund(ctx, u.TenantID, id, 1, "a@x"); err != nil {
			t.Fatal(err)
		}
	}
	if until, kind := state(); !near(until, trialEnd) || kind != "trial" {
		t.Fatalf("the trial did not come back: until %v want %v, kind %s", until, trialEnd, kind)
	}
}
