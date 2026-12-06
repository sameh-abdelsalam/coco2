package billing

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/testdb"
)

// The platform list shows a paid store with its owner and last payment; paid=true keeps only
// subscribed stores.
func TestPlatformStores(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "store-"+suffix, "المالك", "Owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, 5)
	pid, _, _, err := s.Start(ctx, u.TenantID, u.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.MarkPaid(ctx, u.TenantID, pid, 5, "777", "Credit & Debit Card"); err != nil {
		t.Fatal(err)
	}
	if e, err := s.email(ctx, u.TenantID, u.ID); err != nil || e != "owner-"+suffix+"@example.com" {
		t.Fatalf("email: %q %v", e, err)
	}
	list, total, err := s.Stores(ctx, 1, true)
	if err != nil || total < 1 {
		t.Fatalf("stores: %v %d", err, total)
	}
	var row *StoreRow
	for i := range list {
		if list[i].ID == u.TenantID {
			row = &list[i]
		}
	}
	if row == nil || !row.Active || row.LastRef != "777" || row.LastAmount == nil || *row.LastAmount != 5 || row.OwnerEmail == "" {
		t.Fatalf("row: %+v", row)
	}
}
