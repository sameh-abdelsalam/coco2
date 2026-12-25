package attention

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// The owner gets every page's count; a member without a page's permission does not see that page.
func TestCounts(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "at-"+suffix, "المالك", "", "at-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	if err := db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO abandoned_carts (tenant_id, customer_name, phone, last_activity, status) VALUES
			($1, 'أ', '01000000001', NOW(), 'abandoned'), ($1, 'ب', '01000000002', NOW(), 'recovered_self')`, u.TenantID); err != nil {
			return err
		}
		// A closed case still owing the customer waits for the merchant, like the returns tab.
		_, err := tx.Exec(ctx, `INSERT INTO return_cases (tenant_id, type, order_number, customer_name, customer_phone,
			governorate, fault_by, status, money_status, case_date) VALUES
			($1, 'return', 'OR-1', 'أ', '01000000001', 'القاهرة', 'store', 'closed', 'refund_pending', '2026-12-01'),
			($1, 'return', 'OR-2', 'ب', '01000000002', 'القاهرة', 'store', 'closed', 'refunded', '2026-12-01')`, u.TenantID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool)
	all, err := s.Count(ctx, u.TenantID, func(string) bool { return true })
	if err != nil {
		t.Fatal(err)
	}
	if len(all) != 6 || all["suspect-orders"] != 0 || all["abandoned-carts"] != 1 || all["orders"] != 0 || all["returns"] != 1 {
		t.Fatalf("owner counts: %v", all)
	}
	onlyCarts, err := s.Count(ctx, u.TenantID, func(p string) bool { return p == "carts.view" })
	if err != nil {
		t.Fatal(err)
	}
	if len(onlyCarts) != 1 || onlyCarts["abandoned-carts"] != 1 {
		t.Fatalf("member counts: %v", onlyCarts)
	}
}
