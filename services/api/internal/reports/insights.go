package reports

import (
	"context"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
)

// Insights is every side of the store for the orders of a period (owner, 2026-12-04): how
// customers pay, where orders go and how they end, returns and why, who buys, which discount codes
// work, and the stock now. GET /admin/reports/insights?from=&to= (reports.view).
type Insights struct {
	From string `json:"from"`
	To   string `json:"to"`

	Payments     []PaymentRow     `json:"payments"`
	Governorates []GovernorateRow `json:"governorates"`
	Returns      ReturnsReport    `json:"returns"`
	Customers    CustomersReport  `json:"customers"`
	Discounts    []DiscountRow    `json:"discounts"`
	Stock        StockReport      `json:"stock"`
}

// PaymentRow is one way of paying (payment_plan: cod, wallet, deposit).
type PaymentRow struct {
	Plan      string         `json:"plan"`
	Orders    int            `json:"orders"`
	Delivered int            `json:"delivered"`
	Refused   int            `json:"refused"`
	Total     money.Piasters `json:"total"`
	Received  money.Piasters `json:"received"`
}

// GovernorateRow is one governorate: orders, how they ended and the share received.
type GovernorateRow struct {
	Name      string `json:"name"`
	Orders    int    `json:"orders"`
	Delivered int    `json:"delivered"`
	Refused   int    `json:"refused"`
	Returned  int    `json:"returned"`
	Rate      *int   `json:"rate"` // received of the finished ones (received + refused), nil when none finished
}

// ReturnsReport is the return cases of the period's orders.
type ReturnsReport struct {
	Cases         int        `json:"cases"`
	Refusals      int        `json:"refusals"`
	Returns       int        `json:"returns"`
	Exchanges     int        `json:"exchanges"`
	StoreFault    int        `json:"storeFault"`
	CustomerFault int        `json:"customerFault"`
	Reasons       []CountRow `json:"reasons"`  // the 10 most given reasons
	Products      []CountRow `json:"products"` // the 10 most returned products (pieces)
	Damaged       int        `json:"damaged"`  // pieces that came back damaged
}

// CountRow is a name and how many times it came.
type CountRow struct {
	Name  string `json:"name"`
	Count int    `json:"count"`
}

// CustomersReport is who ordered in the period: first-time and returning buyers, and the best.
type CustomersReport struct {
	Buyers    int           `json:"buyers"`    // distinct phones
	New       int           `json:"new"`       // their first order is in the period
	Returning int           `json:"returning"` // ordered before the period too
	Top       []CustomerRow `json:"top"`       // the 10 who paid the most
}

type CustomerRow struct {
	Name     string         `json:"name"`
	Phone    string         `json:"phone"`
	Orders   int            `json:"orders"`
	Received money.Piasters `json:"received"`
}

// DiscountRow is one discount code used in the period.
type DiscountRow struct {
	Code     string         `json:"code"`
	Orders   int            `json:"orders"`
	Discount money.Piasters `json:"discount"`
	Sales    money.Piasters `json:"sales"` // what the customers kept of its received orders
}

// StockReport is the stock now (not the period): its value at cost and at price, and what runs out.
type StockReport struct {
	Variants    int            `json:"variants"`
	Pieces      int            `json:"pieces"`
	CostValue   money.Piasters `json:"costValue"`
	PriceValue  money.Piasters `json:"priceValue"`
	Out         int            `json:"out"`
	Low         int            `json:"low"`
	LowAt       int            `json:"lowAt"`
	WithoutCost int            `json:"withoutCost"` // variants in stock with no cost
}

func (s *Store) Insights(ctx context.Context, tid uuid.UUID, start, end time.Time) (Insights, error) {
	out := Insights{From: start.In(s.loc).Format("2006-01-02"), To: end.Add(-time.Second).In(s.loc).Format("2006-01-02"),
		Payments: []PaymentRow{}, Governorates: []GovernorateRow{}, Discounts: []DiscountRow{},
		Returns: ReturnsReport{Reasons: []CountRow{}, Products: []CountRow{}}, Customers: CustomersReport{Top: []CustomerRow{}}}
	err := db.WithTenantReport(ctx, s.pool, tid, func(tx pgx.Tx) error {
		for _, step := range []func(context.Context, pgx.Tx, uuid.UUID, time.Time, time.Time, *Insights) error{
			s.payments, s.governorates, s.returns, s.customers, s.discounts,
		} {
			if err := step(ctx, tx, tid, start, end, &out); err != nil {
				return err
			}
		}
		return s.stock(ctx, tx, tid, &out)
	})
	return out, err
}

// receivedJoin adds rcv.got, each order of the period's money in (the same rule as Overview and
// Profit), summed once for the period instead of once per order (load test 2026-12-08: 1.9 s each).
const receivedJoin = ` LEFT JOIN (SELECT l.order_id, SUM(CASE WHEN l.kind = 'refund' THEN -l.amount_piasters ELSE l.amount_piasters END) AS got
	FROM order_money_ledger l JOIN orders lo ON lo.id = l.order_id AND lo.tenant_id = $1 AND lo.created_at >= $2 AND lo.created_at < $3
	WHERE l.tenant_id = $1 AND l.kind IN ('transfer', 'cod_collected', 'compensation', 'refund') GROUP BY l.order_id) rcv ON rcv.order_id = o.id`

func (s *Store) payments(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Insights) error {
	rows, err := tx.Query(ctx, `SELECT COALESCE(NULLIF(o.payment_plan, ''), o.payment_method, ''), COUNT(*),
		COUNT(*) FILTER (WHERE o.delivery_status IN `+receivedSQL+`), COUNT(*) FILTER (WHERE o.delivery_status = 'delivery_refused'),
		COALESCE(SUM(o.total_piasters), 0)::bigint, COALESCE(SUM(rcv.got), 0)::bigint
		FROM orders o`+receivedJoin+` WHERE o.tenant_id = $1 AND o.created_at >= $2 AND o.created_at < $3 AND NOT o.uncounted GROUP BY 1 ORDER BY 2 DESC`, tid, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var p PaymentRow
		if err := rows.Scan(&p.Plan, &p.Orders, &p.Delivered, &p.Refused, &p.Total, &p.Received); err != nil {
			return err
		}
		out.Payments = append(out.Payments, p)
	}
	return rows.Err()
}

func (s *Store) governorates(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Insights) error {
	rows, err := tx.Query(ctx, `SELECT COALESCE(NULLIF(TRIM(customer_governorate), ''), 'غير محددة'), COUNT(*),
		COUNT(*) FILTER (WHERE delivery_status IN `+receivedSQL+`), COUNT(*) FILTER (WHERE delivery_status = 'delivery_refused'),
		COUNT(*) FILTER (WHERE delivery_status IN ('partial_return', 'full_return', 'exchanged'))
		FROM orders WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND NOT uncounted GROUP BY 1 ORDER BY 2 DESC`, tid, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var g GovernorateRow
		if err := rows.Scan(&g.Name, &g.Orders, &g.Delivered, &g.Refused, &g.Returned); err != nil {
			return err
		}
		if done := g.Delivered + g.Refused; done > 0 {
			rate := int(float64(g.Delivered)/float64(done)*100 + 0.5)
			g.Rate = &rate
		}
		out.Governorates = append(out.Governorates, g)
	}
	return rows.Err()
}

func (s *Store) returns(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Insights) error {
	// ANY(ARRAY(...)): the period's orders by index, then their cases by return_cases_order (load test 2026-12-08).
	const period = `rc.order_id = ANY(ARRAY(SELECT id FROM orders WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3))`
	const cases = `FROM return_cases rc WHERE rc.tenant_id = $1 AND ` + period
	r := &out.Returns
	if err := tx.QueryRow(ctx, `SELECT COUNT(*), COUNT(*) FILTER (WHERE rc.type = 'refusal'), COUNT(*) FILTER (WHERE rc.type = 'return'),
		COUNT(*) FILTER (WHERE rc.type = 'exchange'), COUNT(*) FILTER (WHERE rc.fault_by = 'store'), COUNT(*) FILTER (WHERE rc.fault_by = 'customer') `+cases,
		tid, start, end).Scan(&r.Cases, &r.Refusals, &r.Returns, &r.Exchanges, &r.StoreFault, &r.CustomerFault); err != nil {
		return err
	}
	var err error
	if r.Reasons, err = countRows(ctx, tx, `SELECT COALESCE(NULLIF(TRIM(rc.reason), ''), 'بدون سبب'), COUNT(*) `+cases+` GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`, tid, start, end); err != nil {
		return err
	}
	if r.Products, err = countRows(ctx, tx, `SELECT ri.name, SUM(ri.quantity)::int FROM return_items ri JOIN return_cases rc ON rc.id = ri.return_case_id
		WHERE ri.tenant_id = $1 AND `+period+`
		GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`, tid, start, end); err != nil {
		return err
	}
	return tx.QueryRow(ctx, `SELECT COALESCE(SUM(ri.quantity), 0)::int FROM return_items ri JOIN return_cases rc ON rc.id = ri.return_case_id
		WHERE ri.tenant_id = $1 AND `+period+` AND ri.condition <> 'good'`,
		tid, start, end).Scan(&r.Damaged)
}

func countRows(ctx context.Context, tx pgx.Tx, sql string, args ...any) ([]CountRow, error) {
	rows, err := tx.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []CountRow{}
	for rows.Next() {
		var c CountRow
		if err := rows.Scan(&c.Name, &c.Count); err != nil {
			return nil, err
		}
		list = append(list, c)
	}
	return list, rows.Err()
}

func (s *Store) customers(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Insights) error {
	c := &out.Customers
	// A buyer is a phone; returning when the same phone ordered before the period. Both sides are
	// read once and joined by the one phone form (load test 2026-12-20: a lookup per buyer passed
	// 60 s on a store of 200,000 orders).
	if err := tx.QueryRow(ctx, `WITH b AS (SELECT DISTINCT `+canonicalPhoneDigits("customer_phone_digits")+` AS d FROM orders
			WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND NOT uncounted AND customer_phone_digits <> ''),
		p AS (SELECT DISTINCT `+canonicalPhoneDigits("customer_phone_digits")+` AS d FROM orders
			WHERE tenant_id = $1 AND created_at < $2 AND NOT uncounted AND customer_phone_digits <> '')
		SELECT COUNT(*), COUNT(p.d) FROM b LEFT JOIN p ON p.d = b.d`, tid, start, end).Scan(&c.Buyers, &c.Returning); err != nil {
		return err
	}
	c.New = c.Buyers - c.Returning
	// The names of the ten only: the name is not in the period's index, so reading it for every order doubled the time.
	rows, err := tx.Query(ctx, `WITH top AS (SELECT MAX(o.id::text)::uuid AS id, `+canonicalPhoneDigits("o.customer_phone_digits")+` AS phone, COUNT(*) AS n, COALESCE(SUM(rcv.got), 0)::bigint AS got
		FROM orders o`+receivedJoin+` WHERE o.tenant_id = $1 AND o.created_at >= $2 AND o.created_at < $3 AND NOT o.uncounted AND o.customer_phone_digits <> ''
		GROUP BY 2 ORDER BY got DESC, n DESC LIMIT 10)
		SELECT o.customer_name, top.phone, top.n, top.got FROM top JOIN orders o ON o.tenant_id = $1 AND o.id = top.id ORDER BY top.got DESC, top.n DESC`, tid, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var r CustomerRow
		if err := rows.Scan(&r.Name, &r.Phone, &r.Orders, &r.Received); err != nil {
			return err
		}
		c.Top = append(c.Top, r)
	}
	return rows.Err()
}

func (s *Store) discounts(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Insights) error {
	// Sales: what the customers kept of the code's received orders, the same as Overview.
	rows, err := tx.Query(ctx, keptSalesSQL+`SELECT UPPER(TRIM(a.discount_code)), COUNT(*), COALESCE(SUM(a.code_discount_piasters), 0)::bigint,
		COALESCE(SUM(k.kept), 0)::bigint
		FROM orders a LEFT JOIN k ON k.id = a.id
		WHERE a.tenant_id = $1 AND a.created_at >= $2 AND a.created_at < $3 AND NOT a.uncounted AND COALESCE(TRIM(a.discount_code), '') <> ''
		GROUP BY 1 ORDER BY 2 DESC`, tid, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var d DiscountRow
		if err := rows.Scan(&d.Code, &d.Orders, &d.Discount, &d.Sales); err != nil {
			return err
		}
		out.Discounts = append(out.Discounts, d)
	}
	return rows.Err()
}

func (s *Store) stock(ctx context.Context, tx pgx.Tx, tid uuid.UUID, out *Insights) error {
	low, err := catalog.LowStockAt(ctx, tx, tid)
	if err != nil {
		return err
	}
	st := &out.Stock
	st.LowAt = low
	return tx.QueryRow(ctx, `SELECT COUNT(*), COALESCE(SUM(GREATEST(stock, 0)), 0)::int,
		COALESCE(SUM(GREATEST(stock, 0) * COALESCE(cost_price_piasters, 0)), 0)::bigint,
		COALESCE(SUM(GREATEST(stock, 0) * price_piasters), 0)::bigint,
		COUNT(*) FILTER (WHERE stock <= 0), COUNT(*) FILTER (WHERE stock > 0 AND stock <= $2),
		COUNT(*) FILTER (WHERE stock > 0 AND cost_price_piasters IS NULL)
		FROM product_variants WHERE tenant_id = $1`, tid, low).Scan(&st.Variants, &st.Pieces, &st.CostValue, &st.PriceValue, &st.Out, &st.Low, &st.WithoutCost)
}

func (h *Handler) insights(w http.ResponseWriter, r *http.Request) {
	h.answer(w, r, "insights", true, func(ctx context.Context, tid uuid.UUID, start, end time.Time) (any, error) {
		return h.store.Insights(ctx, tid, start, end)
	})
}

// canonicalPhoneDigits is a stored phone's digits in the local 01 form, so one customer who
// ordered once as +20... and once as 01... is one buyer in the report.
func canonicalPhoneDigits(col string) string {
	return `(CASE WHEN ` + col + ` LIKE '0020%' AND length(` + col + `) = 14 THEN '0' || substr(` + col + `, 5)
		WHEN ` + col + ` LIKE '20%' AND length(` + col + `) = 12 THEN '0' || substr(` + col + `, 3)
		WHEN length(` + col + `) = 10 AND ` + col + ` ~ '^1[0125][0-9]{8}$' THEN '0' || ` + col + `
		ELSE ` + col + ` END)`
}
