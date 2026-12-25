package reports

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/platform/testdb"
)

// Every line of the profit report from one small store: two delivered orders (one costed at sale,
// one at today's cost), a refused one, a product without a cost, fees on a company paid from its
// collections, a good return, a return trip, a written-off piece and a month of ads.
func TestProfit(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "pf-"+suffix, "المالك", "", "pf-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	var a, b, c, d string
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		var prod, variant string
		if err := tx.QueryRow(ctx, `INSERT INTO products (tenant_id, name, code) VALUES ($1, 'ساعة', $2) RETURNING id::text`, tid, "w-"+suffix).Scan(&prod); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `INSERT INTO product_variants (tenant_id, product_id, name, sku, price_piasters, cost_price_piasters)
			VALUES ($1, $2::uuid, '', $3, 50000, 30000) RETURNING id::text`, tid, prod, "s-"+suffix).Scan(&variant); err != nil {
			return err
		}
		order := func(status string, ship *int64, billing string) (string, error) {
			var id string
			err := tx.QueryRow(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone, delivery_status,
				total_piasters, shipping_cost_piasters, shipping_billing, carrier_label, created_at)
				VALUES ($1, $2, '2026-01-01', 'عميل', '01012345678', $3, 50000, $4, $5, 'بوسطة', NOW() - INTERVAL '1 day') RETURNING id::text`,
				tid, uuid.NewString()[:8], status, ship, billing).Scan(&id)
			return id, err
		}
		item := func(order, name string, qty int, cost *int64, withVariant bool) error {
			v := ""
			if withVariant {
				v = variant
			}
			_, err := tx.Exec(ctx, `INSERT INTO order_items (tenant_id, order_id, name, quantity, unit_price_piasters, position, variant_id, unit_cost_piasters)
				VALUES ($1, $2::uuid, $3, $4, 50000, 0, NULLIF($5, '')::uuid, $6)`, tid, order, name, qty, v, cost)
			return err
		}
		ledger := func(order, kind string, amount, fee int64) error {
			_, err := tx.Exec(ctx, `INSERT INTO order_money_ledger (tenant_id, order_id, kind, amount_piasters, fee_piasters) VALUES ($1, $2::uuid, $3, $4, $5)`,
				tid, order, kind, amount, fee)
			return err
		}
		p := func(v int64) *int64 { return &v }
		var err error
		if a, err = order("delivered", p(4000), "deduct"); err != nil {
			return err
		}
		if b, err = order("partial_return", p(5000), "owed"); err != nil {
			return err
		}
		if c, err = order("delivery_refused", p(4000), "owed"); err != nil {
			return err
		}
		if d, err = order("delivered", nil, ""); err != nil {
			return err
		}
		// a: sold at cost 28000 (saved). b: 2 pieces on duplicate lines at today's cost 30000, one came back good (subtracted once, not per line).
		// c: refused, no goods cost. d: a product without any cost.
		for _, e := range []error{
			item(a, "ساعة", 1, p(28000), true), item(b, "ساعة", 1, nil, true), item(b, "ساعة", 1, nil, true),
			item(c, "ساعة", 1, p(28000), true), item(d, "حقيبة", 1, nil, false),
			// a: collected 50000, fee 6000 of which 4000 is the shipping kept by the company.
			ledger(a, "cod_collected", 50000, 6000),
			// b: 100000 transferred, 50000 refunded, the customer paid 2000 on the return.
			ledger(b, "transfer", 100000, 0), ledger(b, "refund", 50000, 0), ledger(b, "charge", 2000, 0),
			ledger(d, "cod_collected", 50000, 0),
		} {
			if e != nil {
				return e
			}
		}
		var rc string
		if err := tx.QueryRow(ctx, `INSERT INTO return_cases (tenant_id, type, order_id, order_number, customer_name, customer_phone, governorate,
			fault_by, shipping_cost_piasters, status, money_status, case_date) VALUES ($1, 'return', $2::uuid, 'x', 'عميل', '01012345678', 'القاهرة',
			'customer', 3000, 'received', 'refunded', '2026-01-01') RETURNING id::text`, tid, b).Scan(&rc); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO return_items (tenant_id, return_case_id, name, quantity, unit_price_piasters, condition)
			VALUES ($1, $2::uuid, 'ساعة', 1, 50000, 'good')`, tid, rc); err != nil {
			return err
		}
		// a: a return whose refund is still owed: 50000 paid less the customer's 3000 share.
		if _, err := tx.Exec(ctx, `INSERT INTO return_cases (tenant_id, type, order_id, order_number, customer_name, customer_phone, governorate,
			fault_by, customer_share_piasters, paid_by_customer_piasters, status, money_status, case_date) VALUES ($1, 'return', $2::uuid, 'y', 'عميل',
			'01012345678', 'القاهرة', 'customer', 3000, 50000, 'awaiting', 'refund_pending', '2026-01-01')`, tid, a); err != nil {
			return err
		}
		today := time.Now().Add(-24 * time.Hour).Format("2006-01-02")
		if _, err := tx.Exec(ctx, `INSERT INTO damaged_items (tenant_id, product_name, quantity, unit_cost_piasters, source, item_date, status)
			VALUES ($1, 'ساعة', 1, 30000, 'warehouse', $2, 'written_off'), ($1, 'ساعة', 1, 30000, 'warehouse', $2, 'pending'),
			($1, 'ساعة', 1, 30000, 'return', $2, 'written_off'), ($1, 'ساعة', 1, 30000, 'shipping', $2, 'written_off')`, tid, today); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}

	s := NewStore(pool)
	now := time.Now()
	start, end := s.Period("", "", now)
	got, err := s.Profit(ctx, tid, start, end)
	if err != nil {
		t.Fatal(err)
	}
	// In: 50000 + (100000 - 50000) + 50000 = 150000, and 2000 paid on the return.
	if got.Received != 150000 || got.ReturnCharges != 2000 || got.Income != 152000 {
		t.Fatalf("income: %+v", got)
	}
	// Goods: a 28000 + b one kept piece at today's 30000; d has no cost.
	if got.Goods != 58000 || got.GoodsEstimated != 1 || got.LinesWithoutCost != 1 {
		t.Fatalf("goods: %v estimated %d missing %d", got.Goods, got.GoodsEstimated, got.LinesWithoutCost)
	}
	// Shipping: a 4000 + b 5000 + c 4000; d shipped without a saved cost. Return trip 3000.
	if got.Shipping != 13000 || got.ShipmentsWithoutCost != 1 || got.ReturnShipping != 3000 {
		t.Fatalf("shipping: %v without %d return %v", got.Shipping, got.ShipmentsWithoutCost, got.ReturnShipping)
	}
	// Fees: a's 6000 less the 4000 shipping already counted.
	if got.Fees != 2000 {
		t.Fatalf("fees: %v", got.Fees)
	}
	// Damaged: only the written-off warehouse piece; the pending one is shown apart; the return one is in goods,
	// and a piece lost in shipping is the goods of its lost order (never twice).
	if got.Damaged != 30000 || got.DamagedPending != 30000 {
		t.Fatalf("damaged: %v pending %v", got.Damaged, got.DamagedPending)
	}
	if got.RefundsPending != 47000 {
		t.Fatalf("refunds pending: %v", got.RefundsPending)
	}
	if got.Costs != 58000+13000+3000+2000+30000 || got.Net != 152000-got.Costs {
		t.Fatalf("totals: costs %v net %v", got.Costs, got.Net)
	}
	// Days, campaigns and carriers add up to the period: income, and every cost tied to an order.
	var dayIn, dayCost, campIn money.Piasters
	for _, d := range got.Days {
		dayIn, dayCost = dayIn+d.Income, dayCost+d.Costs
	}
	for _, c := range got.Campaigns {
		campIn += c.Income
	}
	if dayIn != got.Income || campIn != got.Income || dayCost != got.Goods+got.Shipping+got.ReturnShipping+got.Fees {
		t.Fatalf("breakdown: days in %v cost %v, campaigns in %v", dayIn, dayCost, campIn)
	}
	if len(got.Carriers) != 1 || got.Carriers[0].Label != "بوسطة" || got.Carriers[0].Shipments != 4 || got.Carriers[0].Refused != 1 ||
		got.Carriers[0].Shipping != 13000 || got.Carriers[0].ReturnShipping != 3000 || got.Carriers[0].Income != got.Income || len(got.Campaigns) != 1 {
		t.Fatalf("carriers: %+v campaigns: %+v", got.Carriers, got.Campaigns)
	}
	if len(got.Products) != 2 {
		t.Fatalf("products: %+v", got.Products)
	}
}

// A month's ads count only for its days inside the period.
func TestMonthShare(t *testing.T) {
	loc := time.FixedZone("EET", 2*3600)
	day := func(s string) time.Time { v, _ := time.ParseInLocation("2006-01-02", s, loc); return v }
	if sh, partial := monthShare("2026-11", day("2026-11-01"), day("2026-12-01"), loc); sh.days != 30 || sh.of != 30 || partial {
		t.Fatalf("whole month: %+v %v", sh, partial)
	}
	if sh, partial := monthShare("2026-11", day("2026-11-24"), day("2026-12-01"), loc); sh.days != 7 || sh.of != 30 || !partial {
		t.Fatalf("last week: %+v %v", sh, partial)
	}
	if sh, _ := monthShare("2026-10", day("2026-11-01"), day("2026-12-01"), loc); sh.days != 0 {
		t.Fatalf("outside: %+v", sh)
	}
}
