package billing

import (
	"context"
	"errors"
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
	if err := s.SetService(ctx, u.TenantID, db.ServiceWhatsApp, false, "a@x"); err != nil || !db.ServiceOff(ctx, pool, u.TenantID, db.ServiceWhatsApp) {
		t.Fatalf("off: %v", err)
	}
	if err := s.SetService(ctx, u.TenantID, db.ServiceWhatsApp, true, "a@x"); err != nil || db.ServiceOff(ctx, pool, u.TenantID, db.ServiceWhatsApp) {
		t.Fatalf("on: %v", err)
	}
	if err := s.SetService(ctx, uuid.New(), db.ServiceWhatsApp, true, "a@x"); !errors.Is(err, ErrNoStore) {
		t.Fatalf("service for unknown store: %v", err)
	}
}

