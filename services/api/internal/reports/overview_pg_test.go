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
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "rp-"+suffix, "المالك", "", "rp-"+suffix+"@example.com", "hash")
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
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "mn-"+suffix, "المالك", "", "mn-"+suffix+"@example.com", "hash")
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

// An order freezes its carrier's label at ship time, so a renamed company holds cash under both
// names: the row sums every label it used in the period (not one picked by MAX) and shows the
// label of its latest shipment.
func TestOverviewCarrierHeldUnderEveryLabel(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "cl-"+suffix, "المالك", "", "cl-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		for _, o := range []struct {
			number, label string
			daysAgo       int
		}{{"CL-OLD", "الاسم القديم", 3}, {"CL-NEW", "الاسم الجديد", 1}} {
			if _, err := tx.Exec(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone,
				delivery_status, carrier, carrier_label, total_piasters, created_at)
				VALUES ($1, $2, '2026-01-01', 'عميل', '01012345678', 'delivered', 'k', $3, 10000, NOW() - make_interval(days => $4))`,
				tid, o.number, o.label, o.daysAgo); err != nil {
				return err
			}
		}
		_, err := tx.Exec(ctx, `INSERT INTO collections (tenant_id, order_number, customer_name, holder, holder_type, amount_piasters, status) VALUES
			($1, 'CL-1', 'عميل', 'الاسم القديم', 'company', 10000, 'held'),
			($1, 'CL-2', 'عميل', 'الاسم الجديد', 'company', 5000, 'held'),
			($1, 'CL-3', 'عميل', 'الاسم الجديد', 'company', 999, 'short'),
			($1, 'CL-4', 'عميل', 'مندوب آخر', 'courier', 7000, 'held')`, tid)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool)
	now := time.Now()
	start, end := s.Period("", "", now)
	o, err := s.Overview(ctx, tid, start, end, now)
	if err != nil {
		t.Fatal(err)
	}
	if len(o.Carriers) != 1 || o.Carriers[0].Label != "الاسم الجديد" || o.Carriers[0].Shipments != 2 || o.Carriers[0].Held != 15000 {
		t.Fatalf("carrier row: %+v", o.Carriers)
	}
}

// A WhatsApp request counts as sent whenever it was sent (sentAt), also when the merchant
// confirmed the order by hand afterwards (the confirm rewrites the channel); only the customer's
// reply counts as confirmed, and a failed send does not count.
func TestOverviewWhatsAppSent(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ws-"+suffix, "المالك", "", "ws-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	add := func(number, status, conf string, confirmedBy any) {
		err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone,
				delivery_status, confirmation, confirmed_by, total_piasters, created_at)
				VALUES ($1, $2, '2026-01-01', 'عميل', '01012345678', $3, $4::jsonb, $5, 10000, NOW() - interval '1 day')`,
				tid, number, status, conf, confirmedBy)
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	add("WS-1", "new", `{"channel":"whatsapp","state":"waiting_reply","sentAt":"2026-11-01T10:00:00Z"}`, nil)
	add("WS-2", "confirmed", `{"channel":"manual","state":"confirmed","sentAt":"2026-11-01T11:00:00Z"}`, "manual")
	add("WS-3", "confirmed", `{"channel":"whatsapp","state":"confirmed","sentAt":"2026-11-02T09:00:00Z"}`, "auto")
	add("WS-4", "new", `{"channel":"whatsapp","state":"send_failed"}`, nil)
	s := NewStore(pool)
	now := time.Now()
	start, end := s.Period("", "", now)
	o, err := s.Overview(ctx, tid, start, end, now)
	if err != nil {
		t.Fatal(err)
	}
	if o.WhatsAppSent != 3 || o.WhatsAppConfirmed != 1 || o.AutoConfirmed != 0 {
		t.Fatalf("whatsapp: sent %d confirmed %d auto %d", o.WhatsAppSent, o.WhatsAppConfirmed, o.AutoConfirmed)
	}
}
