package storefront

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/catalog"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
	"coco/services/api/internal/settings"
)

// The store reads the same customer tier as the dashboard (customer_rating): a number whose
// refusals reach the automatic block is refused at checkout, and cart recovery skips a customer
// under the minimum delivery rate.
func TestCheckoutAndRecoveryUseTheTier(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "rt-"+suffix, "المالك", "", "rt-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	svc := NewService(pool, catalog.NewPGStore(pool), settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool))
	seed := func(phone, status string, n int) {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			for i := 0; i < n; i++ {
				if _, err := tx.Exec(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone, delivery_status, created_at)
					VALUES ($1, $2, '2026-01-01', 'عميل', $3, $4, NOW() - INTERVAL '60 days')`, tid, phone+status+string(rune('a'+i)), phone, status); err != nil {
					return err
				}
			}
			return nil
		}); err != nil {
			t.Fatal(err)
		}
	}
	seed("01011110000", "delivered", 5)
	seed("01011110000", "delivery_refused", 3) // 3 refusals: blocked by default
	seed("01022220000", "delivered", 2)
	seed("01022220000", "delivery_refused", 3) // 40%
	if _, err := pool.Exec(ctx, `INSERT INTO store_settings (tenant_id, order_flow) VALUES ($1, '{}'::jsonb) ON CONFLICT (tenant_id) DO NOTHING`, tid); err != nil {
		t.Fatal(err)
	}

	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		number, err := svc.customerBlocked(ctx, tx, tid, "01011110000")
		blocked := number != ""
		if err != nil || !blocked {
			t.Fatalf("3 refusals not blocked at checkout: %v %v", blocked, err)
		}
		set := RecoverySettings{SkipLowRate: true, MinDeliveryRate: 50}
		ok, err := svc.maySend(ctx, tx, tid, set, "01022220000", time.Now())
		if err != nil || ok {
			t.Fatalf("recovery sent to a 40%% customer: %v %v", ok, err)
		}
		ok, err = svc.maySend(ctx, tx, tid, set, "01033330000", time.Now())
		if err != nil || !ok {
			t.Fatalf("recovery skipped a new customer: %v %v", ok, err)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
