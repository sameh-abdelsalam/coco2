package ads

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

// The delivered result of a campaign is the order that reached the customer and kept at least part
// of its value, the same set as Sources: a full return is neither delivered nor delivered revenue.
func TestPerformanceDeliveredSkipsFullReturns(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ads-"+suffix, "المالك", "", "ads-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	add := func(status string, total int64, daysAgo int) {
		err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone, delivery_status,
				source, total_piasters, created_at) VALUES ($1, $2, '2026-01-01', 'عميل', '01012345678', $3, 'meta', $4,
				NOW() - make_interval(days => $5))`, tid, uuid.NewString()[:8], status, total, daysAgo)
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	add("delivered", 50000, 1)
	add("full_return", 40000, 2)
	add("partial_return", 30000, 2)

	s := NewStore(pool)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	list, err := s.Performance(ctx, tid, today.AddDate(0, 0, -29), today)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 {
		t.Fatalf("rows: %+v", list)
	}
	c := list[0]
	if c.Orders != 3 || c.Confirmed != 3 || c.Delivered != 2 || c.Revenue != 120000 || c.DeliveredRevenue != 80000 {
		t.Fatalf("meta campaign: %+v", c)
	}
}
