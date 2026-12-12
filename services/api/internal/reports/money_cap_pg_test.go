package reports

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

// The report and its CSV carry at most 5000 movements. A period with more used to be cut without
// saying so, while the card promised the export holds every movement; the report now says it.
func TestMoneyReportSaysWhenTheMovementsAreCapped(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "cap-"+suffix, "المالك", "", "cap-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		var id string
		if err := tx.QueryRow(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone, customer_governorate,
			payment_plan, delivery_status, total_piasters, created_at) VALUES ($1, $2, '2026-01-01', 'عميل', '01012345678', 'القاهرة',
			'cod', 'delivered', 100, NOW()) RETURNING id::text`, tid, "CAP-"+suffix).Scan(&id); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO order_money_ledger (tenant_id, order_id, kind, amount_piasters, at)
			SELECT $1, $2::uuid, 'cod_collected', 100, NOW() - make_interval(secs => g) FROM generate_series(1, 5001) g`, tid, id)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	end := time.Now().Add(time.Minute)
	m, err := NewStore(pool).Money(ctx, tid, end.Add(-24*time.Hour), end)
	if err != nil {
		t.Fatal(err)
	}
	if len(m.Entries) != 5000 || !m.EntriesCapped {
		t.Fatalf("entries = %d, capped = %v; want 5000 and true", len(m.Entries), m.EntriesCapped)
	}
	// A period under the cap says nothing, so the card keeps its normal line.
	small, err := NewStore(pool).Money(ctx, tid, end.Add(-30*time.Second), end)
	if err != nil {
		t.Fatal(err)
	}
	if small.EntriesCapped {
		t.Fatalf("a period of %d movements was reported as capped", len(small.Entries))
	}
}
