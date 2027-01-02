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

// Every side of the insights from one store: payment plans, governorates with their rate, a
// return and a refusal with reasons and faults, a returning and a new buyer, a discount code and
// the stock now.
func TestInsights(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "in-"+suffix, "المالك", "", "in-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		order := func(phone, gov, plan, status, code string, total, discount int64, daysAgo int) (string, error) {
			var id string
			err := tx.QueryRow(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone, customer_governorate,
				payment_plan, delivery_status, discount_code, total_piasters, code_discount_piasters, created_at)
				VALUES ($1, $2, '2026-01-01', 'عميل', $3, $4, $5, $6, $7, $8, $9, NOW() - make_interval(days => $10)) RETURNING id::text`,
				tid, uuid.NewString()[:8], phone, gov, plan, status, code, total, discount, daysAgo).Scan(&id)
			return id, err
		}
		pay := func(id string, amount int64) error {
			_, err := tx.Exec(ctx, `INSERT INTO order_money_ledger (tenant_id, order_id, kind, amount_piasters) VALUES ($1, $2::uuid, 'cod_collected', $3)`, tid, id, amount)
			return err
		}
		retCase := func(id, typ, fault, reason string) (string, error) {
			var rc string
			err := tx.QueryRow(ctx, `INSERT INTO return_cases (tenant_id, type, order_id, order_number, customer_name, customer_phone, governorate,
				fault_by, reason, status, money_status, case_date) VALUES ($1, $2, $3::uuid, 'x', 'عميل', '01012345678', 'القاهرة', $4, $5, 'received', 'refunded', '2026-01-01')
				RETURNING id::text`, tid, typ, id, fault, reason).Scan(&rc)
			return rc, err
		}
		// An old order, in the +20 form, makes 01011111111 a returning buyer.
		if _, err := order("+201011111111", "القاهرة", "cod", "delivered", "", 10000, 0, 90); err != nil {
			return err
		}
		a, err := order("01011111111", "القاهرة", "cod", "delivered", "SALE10", 40000, 4000, 2)
		if err != nil {
			return err
		}
		b, err := order("+201022222222", "الجيزة", "wallet", "partial_return", "sale10", 60000, 6000, 1)
		if err != nil {
			return err
		}
		c, err := order("01022222222", "الجيزة", "cod", "delivery_refused", "", 30000, 0, 1)
		if err != nil {
			return err
		}
		if err := pay(a, 40000); err != nil {
			return err
		}
		if err := pay(b, 60000); err != nil {
			return err
		}
		rc, err := retCase(b, "return", "store", "مقاس خطأ")
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO return_items (tenant_id, return_case_id, name, quantity, unit_price_piasters, condition)
			VALUES ($1, $2::uuid, 'قميص', 2, 30000, 'damaged')`, tid, rc); err != nil {
			return err
		}
		if _, err := retCase(c, "refusal", "customer", ""); err != nil {
			return err
		}
		var prod string
		if err := tx.QueryRow(ctx, `INSERT INTO products (tenant_id, name, code) VALUES ($1, 'قميص', $2) RETURNING id::text`, tid, "c-"+suffix).Scan(&prod); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `INSERT INTO product_variants (tenant_id, product_id, name, sku, price_piasters, cost_price_piasters, stock) VALUES
			($1, $2::uuid, 'S', $3, 30000, 20000, 10), ($1, $2::uuid, 'M', $4, 30000, NULL, 2), ($1, $2::uuid, 'L', $5, 30000, 20000, 0)`,
			tid, prod, "s-"+suffix, "m-"+suffix, "l-"+suffix)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}

	s := NewStore(pool)
	start, end := s.Period("", "", time.Now())
	got, err := s.Insights(ctx, tid, start, end)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Payments) != 2 || got.Payments[0].Plan != "cod" || got.Payments[0].Orders != 2 || got.Payments[0].Refused != 1 || got.Payments[0].Received != 40000 {
		t.Fatalf("payments: %+v", got.Payments)
	}
	gov := map[string]GovernorateRow{}
	for _, g := range got.Governorates {
		gov[g.Name] = g
	}
	// Giza: one received (with a return), one refused: 50%.
	if g := gov["الجيزة"]; g.Orders != 2 || g.Refused != 1 || g.Returned != 1 || g.Rate == nil || *g.Rate != 50 {
		t.Fatalf("giza: %+v", g)
	}
	r := got.Returns
	if r.Cases != 2 || r.Returns != 1 || r.Refusals != 1 || r.StoreFault != 1 || r.CustomerFault != 1 || r.Damaged != 2 {
		t.Fatalf("returns: %+v", r)
	}
	if len(r.Products) != 1 || r.Products[0].Count != 2 || len(r.Reasons) != 2 {
		t.Fatalf("returns lists: %+v", r)
	}
	if c := got.Customers; c.Buyers != 2 || c.Returning != 1 || c.New != 1 || len(c.Top) != 2 || c.Top[0].Received != 60000 || c.Top[0].Phone != "01022222222" || c.Top[0].Orders != 2 {
		t.Fatalf("customers: %+v", c)
	}
	// "SALE10" and "sale10" are one code; sales count only what was kept (b sent both pieces back).
	if len(got.Discounts) != 1 || got.Discounts[0].Orders != 2 || got.Discounts[0].Discount != 10000 || got.Discounts[0].Sales != 40000 {
		t.Fatalf("discounts: %+v", got.Discounts)
	}
	// Stock: 12 pieces; cost of the costed ones 10*20000; M has no cost; L is out; M is low (limit 3).
	if st := got.Stock; st.Pieces != 12 || st.CostValue != 200000 || st.PriceValue != 360000 || st.Out != 1 || st.Low != 1 || st.WithoutCost != 1 {
		t.Fatalf("stock: %+v", st)
	}

	// Each buyer's first order follows its orders: counted again when one leaves the count, moves to
	// another number or is deleted.
	for _, step := range []struct {
		do              string
		buyers, newOnes int
	}{
		{`UPDATE orders SET review = '{"state":"fake"}' WHERE tenant_id = $1 AND created_at < NOW() - INTERVAL '60 days'`, 2, 2},
		{`UPDATE orders SET review = NULL WHERE tenant_id = $1 AND created_at < NOW() - INTERVAL '60 days'`, 2, 1},
		{`UPDATE orders SET customer_phone = '01033333333' WHERE tenant_id = $1 AND delivery_status = 'delivery_refused'`, 3, 2},
		{`UPDATE orders SET customer_phone = '1022222222' WHERE tenant_id = $1 AND delivery_status = 'delivery_refused'`, 2, 1},
		{`DELETE FROM orders WHERE tenant_id = $1 AND created_at < NOW() - INTERVAL '60 days'`, 2, 2},
	} {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error { _, err := tx.Exec(ctx, step.do, tid); return err }); err != nil {
			t.Fatal(err)
		}
		if got, err = s.Insights(ctx, tid, start, end); err != nil || got.Customers.Buyers != step.buyers || got.Customers.New != step.newOnes {
			t.Fatalf("%s: %+v %v", step.do, got.Customers, err)
		}
	}
}
