package ads

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// Orders are grouped by source on the server: every order counts in orders and revenue, only the
// ones that reached the customer count as delivered, and their kept value drops by each refund.
func TestSources(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ads-"+suffix, "المالك", "", "ads-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	add := func(source, status string, total, refund int64, daysAgo int) {
		err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			var id string
			if err := tx.QueryRow(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone, delivery_status,
				source, total_piasters, created_at) VALUES ($1, $2, '2026-01-01', 'عميل', '01012345678', $3, $4, $5,
				NOW() - make_interval(days => $6)) RETURNING id::text`, tid, uuid.NewString()[:8], status, source, total, daysAgo).Scan(&id); err != nil {
				return err
			}
			if refund == 0 {
				return nil
			}
			_, err := tx.Exec(ctx, `INSERT INTO order_money_ledger (tenant_id, order_id, kind, amount_piasters) VALUES ($1, $2::uuid, 'refund', $3)`, tid, id, refund)
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	add("meta", "delivered", 50000, 0, 1)
	add("meta", "partial_return", 40000, 15000, 2)
	add("meta", "delivery_refused", 30000, 0, 2)
	add("meta", "delivered", 90000, 0, 40) // outside the period
	add("tiktok", "new", 20000, 0, 0)

	s := NewStore(pool)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	list, err := s.Sources(ctx, tid, today.AddDate(0, 0, -29), today)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 2 || list[0].Source != "meta" || list[1].Source != "tiktok" {
		t.Fatalf("sources: %+v", list)
	}
	m := list[0]
	if m.Orders != 3 || m.Revenue != 120000 || m.Delivered != 2 || m.Kept != 75000 {
		t.Fatalf("meta: %+v", m)
	}
	if list[1].Orders != 1 || list[1].Delivered != 0 || list[1].Kept != 0 {
		t.Fatalf("tiktok: %+v", list[1])
	}

	all, err := s.Sources(ctx, tid, time.Time{}, today)
	if err != nil {
		t.Fatal(err)
	}
	if all[0].Orders != 4 || all[0].Kept != 165000 {
		t.Fatalf("all time: %+v", all[0])
	}
}
