package reports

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

// The figures come from the orders of the period: counts per status, the delivery rate, sales of
// received orders, the carriers, every day of the period and the products sold.
func TestOverview(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "rp-"+suffix, "المالك", "rp-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	add := func(status, carrier string, total int64, daysAgo int) {
		err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			var id string
			if err := tx.QueryRow(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone, delivery_status,
				carrier, carrier_label, total_piasters, created_at) VALUES ($1, $2, '2026-01-01', 'عميل', '01012345678', $3, $4, $4, $5,
				NOW() - make_interval(days => $6)) RETURNING id::text`, tid, uuid.NewString()[:8], status, carrier, total, daysAgo).Scan(&id); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, `INSERT INTO order_items (order_id, tenant_id, name, quantity, unit_price_piasters, position) VALUES ($1::uuid, $2, 'ساعة', 1, $3, 0)`, id, tid, total)
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	add("delivered", "سريع", 30000, 2)
	add("delivered", "سريع", 50000, 1)
	add("delivery_refused", "سريع", 20000, 1)
	add("new", "", 10000, 0)
	add("delivered", "سريع", 99000, 60) // outside the period

	s := NewStore(pool)
	now := time.Now()
	start, end := s.Period("", "", now)
	o, err := s.Overview(ctx, tid, start, end, now)
	if err != nil {
		t.Fatal(err)
	}
	if o.Orders != 4 || o.Delivered != 2 || o.Refused != 1 || o.New != 1 || o.DeliveryRate == nil || *o.DeliveryRate != 67 {
		t.Fatalf("counts: %+v", o)
	}
	if o.Sales != 80000 || o.AverageSale != 40000 || o.TodayOrders != 1 {
		t.Fatalf("money: sales %v avg %v today %d", o.Sales, o.AverageSale, o.TodayOrders)
	}
	if len(o.Carriers) != 1 || o.Carriers[0].Shipments != 3 || o.Carriers[0].Delivered != 2 || o.Carriers[0].Refused != 1 {
		t.Fatalf("carriers: %+v", o.Carriers)
	}
	if len(o.Days) != 30 || len(o.Products) != 1 || o.Products[0].Quantity != 2 {
		t.Fatalf("days %d products %+v", len(o.Days), o.Products)
	}
}

// The money report adds the ledger of the period by kind: in, refunds, remittance fees and the net.
func TestMoney(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "mn-"+suffix, "المالك", "mn-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		var id string
		if err := tx.QueryRow(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone) VALUES ($1, 'OR-M1', '2026-01-01', 'عميل', '01012345678') RETURNING id::text`, tid).Scan(&id); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO order_money_ledger (tenant_id, order_id, kind, amount_piasters, fee_piasters, channel) VALUES
			($1, $2::uuid, 'transfer', 10000, 0, 'فودافون كاش'), ($1, $2::uuid, 'cod_collected', 40000, 0, 'كاش'),
			($1, $2::uuid, 'refund', 5000, 0, 'كاش'), ($1, $2::uuid, 'remittance', 40000, 3000, 'سريع')`, tid, id)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool)
	start, end := s.Period("", "", time.Now())
	m, err := s.Money(ctx, tid, start, end)
	if err != nil {
		t.Fatal(err)
	}
	if m.In != 50000 || m.Refunds != 5000 || m.Fees != 3000 || m.Net != 42000 || m.Remitted != 40000 || len(m.Entries) != 4 || m.Entries[0].OrderNumber != "OR-M1" {
		t.Fatalf("money: %+v", m)
	}
}
