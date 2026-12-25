package reports

import (
	"context"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
)

// Profit is the store's profit and loss for the orders created in a period (owner, 2026-12-04):
// what came in, every cost taken from it, and the net. Each cost is counted in one place only:
//
//   - Received: transfers, cash collected and compensations, less refunds (the same as Overview).
//   - ReturnCharges: what customers paid on return cases (ledger kind "charge").
//   - Goods: the cost of what the customer kept (received orders and lost ones, less pieces that
//     came back in good condition), at the cost saved when sold (migration 0057), else the
//     variant's cost now (GoodsEstimated counts those lines).
//   - Shipping: each shipment's cost saved when handed to the carrier; ReturnShipping: return trips.
//   - Fees: collection and payment fees from the ledger; for a company paid from its collections
//     the shipping it kept is taken out of them, since Shipping already counts it.
//   - Damaged: pieces written off from the warehouse only. Damaged returns stay in Goods (not
//     subtracted as "came back"), and pieces lost or damaged in shipping are Goods of a "lost"
//     order, so counting their damaged records too would take them twice.
//   - Ads: the month's ad spend, the share of the period's days in each month.
type Profit struct {
	From string `json:"from"`
	To   string `json:"to"`

	Received      money.Piasters `json:"received"`
	ReturnCharges money.Piasters `json:"returnCharges"`
	Income        money.Piasters `json:"income"`

	Goods          money.Piasters `json:"goods"`
	Shipping       money.Piasters `json:"shipping"`
	ReturnShipping money.Piasters `json:"returnShipping"`
	Fees           money.Piasters `json:"fees"`
	Damaged        money.Piasters `json:"damaged"`
	Ads            money.Piasters `json:"ads"`
	Costs          money.Piasters `json:"costs"`

	Net money.Piasters `json:"net"`

	// What makes the net less certain, shown next to it instead of a silent guess.
	LinesWithoutCost     int            `json:"linesWithoutCost"`     // order lines whose product has no cost
	GoodsEstimated       int            `json:"goodsEstimated"`       // lines costed at today's cost
	ShipmentsWithoutCost int            `json:"shipmentsWithoutCost"` // shipped orders with no saved shipping cost
	DamagedPending       money.Piasters `json:"damagedPending"`       // damaged pieces still waiting for a decision
	RefundsPending       money.Piasters `json:"refundsPending"`       // owed to customers for returns, not paid back yet, so still in Received
	AdsPartial           bool           `json:"adsPartial"`           // the period covers part of a month

	Products  []ProductProfit  `json:"products"`
	Days      []DayProfit      `json:"days"`
	Campaigns []CampaignProfit `json:"campaigns"`
	Carriers  []CarrierProfit  `json:"carriers"`
}

// ProductProfit is one product's margin before shipping, fees and ads: pieces the customers kept,
// at the price they were sold for, less their cost.
type ProductProfit struct {
	Name        string         `json:"name"`
	Quantity    int            `json:"quantity"`
	Sales       money.Piasters `json:"sales"`
	Cost        money.Piasters `json:"cost"`
	Margin      money.Piasters `json:"margin"`
	MissingCost bool           `json:"missingCost"`
}

// Orders created in the period, by the store.
const periodOrdersSQL = `SELECT id, delivery_status, shipping_cost_piasters, shipping_billing FROM orders
	WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND NOT uncounted`

// Statuses whose goods left the store for good (received ones; lost ones are gone too).
const keptSQL = `('delivered', 'partial_return', 'full_return', 'exchanged', 'lost')`

// Statuses of an order handed to a carrier.
const shippedSQL = `('shipped', 'delivered', 'delivery_refused', 'partial_return', 'full_return', 'exchanged', 'lost')`

func (s *Store) Profit(ctx context.Context, tid uuid.UUID, start, end time.Time) (Profit, error) {
	out := Profit{From: start.In(s.loc).Format("2006-01-02"), To: end.Add(-time.Second).In(s.loc).Format("2006-01-02"), Products: []ProductProfit{},
		Days: []DayProfit{}, Campaigns: []CampaignProfit{}, Carriers: []CarrierProfit{}}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		// Money in and fees, one ledger pass.
		if err := tx.QueryRow(ctx, `WITH o AS (`+periodOrdersSQL+`),
			l AS (SELECT l.order_id,
				COALESCE(SUM(CASE WHEN l.kind = 'refund' THEN -l.amount_piasters ELSE l.amount_piasters END)
					FILTER (WHERE l.kind IN ('transfer', 'cod_collected', 'compensation', 'refund')), 0) AS received,
				COALESCE(SUM(l.amount_piasters) FILTER (WHERE l.kind = 'charge'), 0) AS charges,
				COALESCE(SUM(l.fee_piasters), 0) AS fees
				FROM order_money_ledger l JOIN o ON o.id = l.order_id WHERE l.tenant_id = $1 GROUP BY l.order_id)
			SELECT COALESCE(SUM(l.received), 0)::bigint, COALESCE(SUM(l.charges), 0)::bigint,
				COALESCE(SUM(CASE WHEN o.shipping_billing = 'deduct' THEN GREATEST(l.fees - COALESCE(o.shipping_cost_piasters, 0), 0) ELSE l.fees END), 0)::bigint
			FROM l JOIN o ON o.id = l.order_id`, tid, start, end).Scan(&out.Received, &out.ReturnCharges, &out.Fees); err != nil {
			return err
		}
		// Shipping, outbound and return trips.
		if err := tx.QueryRow(ctx, `WITH o AS (`+periodOrdersSQL+`)
			SELECT COALESCE(SUM(shipping_cost_piasters) FILTER (WHERE delivery_status IN `+shippedSQL+`), 0)::bigint,
				COUNT(*) FILTER (WHERE delivery_status IN `+shippedSQL+` AND shipping_cost_piasters IS NULL),
				(SELECT COALESCE(SUM(rc.shipping_cost_piasters), 0)::bigint FROM return_cases rc JOIN o ON o.id = rc.order_id WHERE rc.tenant_id = $1),
				(SELECT COALESCE(SUM(GREATEST(rc.paid_by_customer_piasters - rc.customer_share_piasters - rc.surcharge_piasters, 0)), 0)::bigint
					FROM return_cases rc JOIN o ON o.id = rc.order_id WHERE rc.tenant_id = $1 AND rc.money_status = 'refund_pending')
			FROM o`, tid, start, end).Scan(&out.Shipping, &out.ShipmentsWithoutCost, &out.ReturnShipping, &out.RefundsPending); err != nil {
			return err
		}
		if err := s.goods(ctx, tx, tid, start, end, &out); err != nil {
			return err
		}
		from, to := start.In(s.loc).Format("2006-01-02"), end.In(s.loc).Format("2006-01-02")
		if err := tx.QueryRow(ctx, `SELECT
			COALESCE(SUM(quantity * unit_cost_piasters) FILTER (WHERE status = 'written_off'), 0)::bigint,
			COALESCE(SUM(quantity * unit_cost_piasters) FILTER (WHERE status = 'pending'), 0)::bigint
			FROM damaged_items WHERE tenant_id = $1 AND source = 'warehouse' AND item_date >= $2 AND item_date < $3`,
			tid, from, to).Scan(&out.Damaged, &out.DamagedPending); err != nil {
			return err
		}
		if err := s.ads(ctx, tx, tid, start, end, &out); err != nil {
			return err
		}
		return s.breakdown(ctx, tx, tid, start, end, &out)
	})
	if err != nil {
		return out, err
	}
	out.Income = out.Received + out.ReturnCharges
	out.Costs = out.Goods + out.Shipping + out.ReturnShipping + out.Fees + out.Damaged + out.Ads
	out.Net = out.Income - out.Costs
	return out, nil
}

// goods counts the cost of what the customers kept, and each product's margin.
func (s *Store) goods(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Profit) error {
	rows, err := tx.Query(ctx, `WITH o AS (`+periodOrdersSQL+`),
		sold AS (SELECT i.order_id, i.name, i.variant, SUM(i.quantity) AS quantity,
			SUM(i.quantity * i.unit_price_piasters) AS value,
			SUM(i.quantity * COALESCE(i.unit_cost_piasters, v.cost_price_piasters)) AS cost_value,
			BOOL_OR(COALESCE(i.unit_cost_piasters, v.cost_price_piasters) IS NULL) AS no_cost,
			BOOL_OR(i.unit_cost_piasters IS NULL AND v.cost_price_piasters IS NOT NULL) AS today
			FROM order_items i
			LEFT JOIN product_variants v ON v.tenant_id = i.tenant_id AND v.id = i.variant_id
			-- ANY(ARRAY(...)): the period's orders looked up by index, never every item of the store (load test 2026-12-09).
			-- Duplicate lines of one piece are summed first, or a returned piece is subtracted
			-- once per line and the kept quantity (and goods cost) falls too far.
			WHERE i.tenant_id = $1 AND i.order_id = ANY(ARRAY(SELECT id FROM o WHERE delivery_status IN `+keptSQL+`))
			GROUP BY i.order_id, i.name, i.variant),
		back AS (SELECT rc.order_id, ri.name, ri.variant, SUM(ri.quantity)::int AS quantity
			FROM return_items ri JOIN return_cases rc ON rc.id = ri.return_case_id
			WHERE ri.tenant_id = $1 AND rc.order_id = ANY(ARRAY(SELECT id FROM o)) AND rc.type IN ('return', 'exchange') AND ri.condition = 'good'
			GROUP BY 1, 2, 3),
		line AS (SELECT s.name, s.no_cost, s.today,
			GREATEST(s.quantity - COALESCE(b.quantity, 0), 0) AS kept,
			ROUND(s.value * GREATEST(s.quantity - COALESCE(b.quantity, 0), 0)::numeric / NULLIF(s.quantity, 0))::bigint AS sales,
			ROUND(COALESCE(s.cost_value, 0) * GREATEST(s.quantity - COALESCE(b.quantity, 0), 0)::numeric / NULLIF(s.quantity, 0))::bigint AS cost
			FROM sold s LEFT JOIN back b ON b.order_id = s.order_id AND b.name = s.name AND b.variant = s.variant)
		SELECT name, SUM(kept)::int, SUM(sales)::bigint, COALESCE(SUM(cost), 0)::bigint,
			COUNT(*) FILTER (WHERE kept > 0 AND no_cost), COUNT(*) FILTER (WHERE kept > 0 AND today)
		FROM line GROUP BY name HAVING SUM(kept) > 0 ORDER BY 3 DESC`, tid, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var p ProductProfit
		var missing, estimated int
		if err := rows.Scan(&p.Name, &p.Quantity, &p.Sales, &p.Cost, &missing, &estimated); err != nil {
			return err
		}
		p.MissingCost = missing > 0
		p.Margin = p.Sales - p.Cost
		out.Goods += p.Cost
		out.LinesWithoutCost += missing
		out.GoodsEstimated += estimated
		out.Products = append(out.Products, p)
	}
	return rows.Err()
}

// ads takes each month's ad spend in the share of its days that fall in the period.
func (s *Store) ads(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Profit) error {
	first, last := start.In(s.loc), end.Add(-time.Second).In(s.loc)
	rows, err := tx.Query(ctx, `SELECT month, SUM(amount)::bigint FROM ad_spend WHERE tenant_id = $1 AND month >= $2 AND month <= $3 GROUP BY month`,
		tid, first.Format("2006-01"), last.Format("2006-01"))
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var month string
		var amount money.Piasters
		if err := rows.Scan(&month, &amount); err != nil {
			return err
		}
		share, partial := monthShare(month, start, end, s.loc)
		out.Ads += money.Piasters(int64(amount) * int64(share.days) / int64(share.of))
		out.AdsPartial = out.AdsPartial || partial
	}
	return rows.Err()
}

type daysShare struct{ days, of int }

// monthShare is how many of a month's days ("2006-01") fall in [start, end).
func monthShare(month string, start, end time.Time, loc *time.Location) (daysShare, bool) {
	m, err := time.ParseInLocation("2006-01", month, loc)
	if err != nil {
		return daysShare{0, 1}, false
	}
	next := m.AddDate(0, 1, 0)
	of := int(next.Sub(m).Hours()/24 + 0.5)
	from, to := m, next
	if start.After(from) {
		from = start
	}
	if end.Before(to) {
		to = end
	}
	if !to.After(from) {
		return daysShare{0, of}, false
	}
	days := int(to.Sub(from).Hours()/24 + 0.5)
	if days > of {
		days = of
	}
	return daysShare{days, of}, days < of
}

// Never kept: the ad spend in it changes without growing the store's version (events.offStore).
func (h *Handler) profit(w http.ResponseWriter, r *http.Request) {
	h.answer(w, r, "profit", false, func(ctx context.Context, tid uuid.UUID, start, end time.Time) (any, error) {
		return h.store.Profit(ctx, tid, start, end)
	})
}
