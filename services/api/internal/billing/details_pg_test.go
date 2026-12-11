package billing

import (
	"context"
	"testing"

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
	if len(d.Team) != 1 || d.Team[0].Role != "owner" || len(d.Payments) != 1 || d.Payments[0].Status != "paid" || d.Trial {
		t.Fatalf("details: %+v", d)
	}
	if len(d.Log) != 2 || d.Log[0].Action != "blocked" || d.Log[1].Action != "paid" {
		t.Fatalf("log: %+v", d.Log)
	}
}
