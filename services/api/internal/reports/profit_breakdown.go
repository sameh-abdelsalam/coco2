package reports

import (
	"cmp"
	"context"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/ads"
	"coco/services/api/internal/platform/money"
)

// DayProfit is one day's orders (by the day they were made): what came in, what they cost
// (goods, shipping, return trips and fees) and the difference. Ads and damaged pieces are not
// tied to one order, so they count only in the period's net.
type DayProfit struct {
	Date   string         `json:"date"`
	Orders int            `json:"orders"`
	Income money.Piasters `json:"income"`
	Costs  money.Piasters `json:"costs"`
	Net    money.Piasters `json:"net"`
}

// CampaignProfit is one ad campaign: its orders, what they brought, what they cost, its spend in
// the period and the net. Orders with no campaign are one row with an empty platform and campaign.
type CampaignProfit struct {
	Platform string         `json:"platform"`
	Campaign string         `json:"campaign"`
	Orders   int            `json:"orders"`
	Income   money.Piasters `json:"income"`
	Costs    money.Piasters `json:"costs"`
	Spend    money.Piasters `json:"spend"`
	Net      money.Piasters `json:"net"`
}

// CarrierProfit is one shipping company or courier: shipments, refusals, the shipping and return
// trips it cost, and what its orders brought in.
type CarrierProfit struct {
	Label          string         `json:"label"`
	Shipments      int            `json:"shipments"`
	Refused        int            `json:"refused"`
	Shipping       money.Piasters `json:"shipping"`
	ReturnShipping money.Piasters `json:"returnShipping"`
	Income         money.Piasters `json:"income"`
}

// profitSQL gives each order of the period its money in and its own costs once, then sums them for the
// period, each day, campaign and carrier, and the pieces sold for each product, so they all add up.
// The same orders were read four times before (1.1 s for 69,000 orders, docs/17).
const profitSQL = `WITH o AS (SELECT id, created_at, delivery_status, shipping_cost_piasters, shipping_billing,
		COALESCE(NULLIF(carrier_label, ''), carrier, '') AS carrier, COALESCE(source, '') AS platform, campaign
		FROM orders WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND NOT uncounted),
	-- ANY(ARRAY(...)) here and below: the period's orders looked up by index, never every row of the store.
	l AS (SELECT order_id,
		COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount_piasters ELSE amount_piasters END)
			FILTER (WHERE kind IN ('transfer', 'cod_collected', 'compensation', 'refund')), 0) AS received,
		COALESCE(SUM(amount_piasters) FILTER (WHERE kind = 'charge'), 0) AS charges,
		COALESCE(SUM(fee_piasters), 0) AS fees
		FROM order_money_ledger WHERE tenant_id = $1 AND order_id = ANY(ARRAY(SELECT id FROM o)) GROUP BY order_id),
	back AS (SELECT rc.order_id, ri.name, ri.variant, SUM(ri.quantity)::int AS quantity
		FROM return_items ri JOIN return_cases rc ON rc.id = ri.return_case_id
		WHERE ri.tenant_id = $1 AND rc.order_id = ANY(ARRAY(SELECT id FROM o)) AND rc.type IN ('return', 'exchange') AND ri.condition = 'good' GROUP BY 1, 2, 3),
	-- Duplicate lines of one piece are summed first, or a returned piece is subtracted once per line
	-- and the kept quantity (and goods cost) falls too far.
	sold AS (SELECT i.order_id, i.name, i.variant, SUM(i.quantity) AS quantity,
		SUM(i.quantity * i.unit_price_piasters) AS value,
		SUM(i.quantity * COALESCE(i.unit_cost_piasters, v.cost_price_piasters, 0)) AS cost_value,
		BOOL_OR(COALESCE(i.unit_cost_piasters, v.cost_price_piasters) IS NULL) AS no_cost,
		BOOL_OR(i.unit_cost_piasters IS NULL AND v.cost_price_piasters IS NOT NULL) AS today
		FROM order_items i
		LEFT JOIN product_variants v ON v.tenant_id = i.tenant_id AND v.id = i.variant_id
		WHERE i.tenant_id = $1 AND i.order_id = ANY(ARRAY(SELECT id FROM o WHERE delivery_status IN ` + keptSQL + `))
		GROUP BY i.order_id, i.name, i.variant),
	line AS (SELECT order_id, name, no_cost, today, kept, ROUND(value * kept::numeric / NULLIF(quantity, 0)) AS sales,
		ROUND(cost_value * kept::numeric / NULLIF(quantity, 0)) AS cost
		FROM (SELECT s.*, GREATEST(s.quantity - COALESCE(b.quantity, 0), 0) AS kept
			FROM sold s LEFT JOIN back b ON b.order_id = s.order_id AND b.name = s.name AND b.variant = s.variant) x),
	g AS (SELECT order_id, SUM(cost) AS goods FROM line GROUP BY order_id),
	r AS (SELECT order_id, SUM(shipping_cost_piasters) AS trips,
		SUM(GREATEST(paid_by_customer_piasters - customer_share_piasters - surcharge_piasters, 0)) FILTER (WHERE money_status = 'refund_pending') AS refunds
		FROM return_cases WHERE tenant_id = $1 AND order_id = ANY(ARRAY(SELECT id FROM o)) GROUP BY order_id),
	po AS (SELECT to_char(o.created_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS day, o.platform, o.campaign,
		CASE WHEN o.delivery_status IN ` + shippedSQL + ` THEN o.carrier ELSE '' END AS shipper,
		(o.delivery_status = 'delivery_refused') AS refused,
		(o.delivery_status IN ` + shippedSQL + ` AND o.shipping_cost_piasters IS NULL) AS no_ship_cost,
		l.received, l.charges, g.goods, r.trips, r.refunds,
		CASE WHEN o.delivery_status IN ` + shippedSQL + ` THEN o.shipping_cost_piasters END AS ship,
		CASE WHEN o.shipping_billing = 'deduct' THEN GREATEST(l.fees - COALESCE(o.shipping_cost_piasters, 0), 0) ELSE l.fees END AS fees
		FROM o LEFT JOIN l ON l.order_id = o.id LEFT JOIN g ON g.order_id = o.id LEFT JOIN r ON r.order_id = o.id)
	SELECT GROUPING(day, platform, shipper), COALESCE(day, ''), COALESCE(platform, ''), COALESCE(campaign, ''), COALESCE(shipper, ''),
		COUNT(*), COUNT(*) FILTER (WHERE refused), COUNT(*) FILTER (WHERE no_ship_cost),
		COALESCE(SUM(received), 0)::bigint, COALESCE(SUM(charges), 0)::bigint, COALESCE(SUM(goods), 0)::bigint,
		COALESCE(SUM(ship), 0)::bigint, COALESCE(SUM(trips), 0)::bigint, COALESCE(SUM(fees), 0)::bigint, COALESCE(SUM(refunds), 0)::bigint
		FROM po GROUP BY GROUPING SETS ((), (day), (platform, campaign), (shipper))
	UNION ALL SELECT 8, '', '', name, '', SUM(kept)::int, COUNT(*) FILTER (WHERE kept > 0 AND no_cost), COUNT(*) FILTER (WHERE kept > 0 AND today),
		COALESCE(SUM(sales), 0)::bigint, 0, COALESCE(SUM(cost), 0)::bigint, 0, 0, 0, 0
		FROM line GROUP BY name HAVING SUM(kept) > 0
	ORDER BY 6 DESC`

// breakdown fills the period's totals, products, days, campaigns and carriers.
func (s *Store) breakdown(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, spends []ads.CampaignSpend, out *Profit) error {
	const byDay, byCampaign, byCarrier, whole, product = 3, 5, 6, 7, 8 // GROUPING: a bit is 0 for the column grouped by
	rows, err := tx.Query(ctx, profitSQL, tid, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	days := map[string]DayProfit{}
	for rows.Next() {
		var set, orders, refused, noCost int
		var day, platform, name, carrier string
		var received, charges, goods, ship, trips, fees, refunds money.Piasters
		if err := rows.Scan(&set, &day, &platform, &name, &carrier, &orders, &refused, &noCost, &received, &charges, &goods, &ship, &trips, &fees, &refunds); err != nil {
			return err
		}
		income, costs := received+charges, goods+ship+trips+fees
		switch {
		case set == whole:
			out.Received, out.ReturnCharges, out.Goods, out.Shipping, out.ReturnShipping, out.Fees = received, charges, goods, ship, trips, fees
			out.ShipmentsWithoutCost, out.RefundsPending = noCost, refunds
		case set == product:
			missing, estimated := refused, noCost
			out.LinesWithoutCost += missing
			out.GoodsEstimated += estimated
			out.Products = append(out.Products, ProductProfit{Name: name, Quantity: orders, Sales: received, Cost: goods, Margin: received - goods, MissingCost: missing > 0})
		case set == byDay:
			days[day] = DayProfit{Date: day, Orders: orders, Income: income, Costs: costs, Net: income - costs}
		case set == byCampaign:
			out.Campaigns = append(out.Campaigns, CampaignProfit{Platform: platform, Campaign: name, Orders: orders, Income: income, Costs: costs})
		case set == byCarrier && carrier != "":
			out.Carriers = append(out.Carriers, CarrierProfit{Label: carrier, Shipments: orders, Refused: refused, Shipping: ship, ReturnShipping: trips, Income: income})
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	slices.SortStableFunc(out.Products, func(a, b ProductProfit) int { return cmp.Compare(b.Sales, a.Sales) })
	// Every day of the period, so the chart has no gaps.
	for t := start.In(s.loc); t.Before(end); t = t.AddDate(0, 0, 1) {
		key := t.Format("2006-01-02")
		d, ok := days[key]
		if !ok {
			d = DayProfit{Date: key}
		}
		out.Days = append(out.Days, d)
	}
	addSpend(spends, out)
	return nil
}

// addSpend adds each campaign's ad spend and its net (a campaign with spend and no orders still
// shows: money spent for nothing).
func addSpend(spends []ads.CampaignSpend, out *Profit) {
	index := map[[2]string]int{}
	for i, c := range out.Campaigns {
		index[[2]string{c.Platform, c.Campaign}] = i
	}
	for _, x := range spends {
		i, ok := index[[2]string{x.Platform, x.Campaign}]
		if !ok && x.ID != "" {
			i, ok = index[[2]string{x.Platform, x.ID}] // the ad's link may carry the campaign's id
		}
		if !ok {
			i = len(out.Campaigns)
			index[[2]string{x.Platform, x.Campaign}] = i
			out.Campaigns = append(out.Campaigns, CampaignProfit{Platform: x.Platform, Campaign: x.Campaign})
		}
		out.Campaigns[i].Spend += x.Amount
	}
	for i := range out.Campaigns {
		c := &out.Campaigns[i]
		c.Net = c.Income - c.Costs - c.Spend
	}
}
