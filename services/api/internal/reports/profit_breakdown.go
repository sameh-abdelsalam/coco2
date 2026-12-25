package reports

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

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

// perOrderSQL gives each order of the period its money in and its own costs, by the same rules as
// Profit, so the days, campaigns and carriers add up to the period's figures.
const perOrderSQL = `WITH o AS (SELECT id, created_at, delivery_status, shipping_cost_piasters, shipping_billing,
		COALESCE(NULLIF(carrier_label, ''), carrier, '') AS carrier, COALESCE(source, '') AS platform,
		COALESCE(attribution->>'campaign', '') AS campaign
		FROM orders WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND NOT uncounted),
	l AS (SELECT l.order_id,
		COALESCE(SUM(CASE WHEN l.kind = 'refund' THEN -l.amount_piasters ELSE l.amount_piasters END)
			FILTER (WHERE l.kind IN ('transfer', 'cod_collected', 'compensation', 'refund', 'charge')), 0) AS income,
		COALESCE(SUM(l.fee_piasters), 0) AS fees
		FROM order_money_ledger l JOIN o ON o.id = l.order_id WHERE l.tenant_id = $1 GROUP BY l.order_id),
	back AS (SELECT rc.order_id, ri.name, ri.variant, SUM(ri.quantity)::int AS quantity
		FROM return_items ri JOIN return_cases rc ON rc.id = ri.return_case_id
		WHERE ri.tenant_id = $1 AND rc.order_id = ANY(ARRAY(SELECT id FROM o)) AND rc.type IN ('return', 'exchange') AND ri.condition = 'good' GROUP BY 1, 2, 3),
	sold AS (SELECT i.order_id, i.name, i.variant, SUM(i.quantity) AS quantity,
		SUM(i.quantity * COALESCE(i.unit_cost_piasters, v.cost_price_piasters, 0)) AS cost_value
		FROM order_items i
		LEFT JOIN product_variants v ON v.tenant_id = i.tenant_id AND v.id = i.variant_id
		WHERE i.tenant_id = $1 AND i.order_id = ANY(ARRAY(SELECT id FROM o WHERE delivery_status IN ` + keptSQL + `))
		GROUP BY i.order_id, i.name, i.variant),
	g AS (SELECT s.order_id, SUM(ROUND(s.cost_value * GREATEST(s.quantity - COALESCE(b.quantity, 0), 0)::numeric / NULLIF(s.quantity, 0))) AS goods
		FROM sold s
		LEFT JOIN back b ON b.order_id = s.order_id AND b.name = s.name AND b.variant = s.variant
		GROUP BY s.order_id),
	r AS (SELECT rc.order_id, SUM(rc.shipping_cost_piasters) AS trips FROM return_cases rc
		WHERE rc.tenant_id = $1 AND rc.order_id = ANY(ARRAY(SELECT id FROM o)) GROUP BY rc.order_id),
	po AS (SELECT o.*, COALESCE(l.income, 0) AS income,
		CASE WHEN o.delivery_status IN ` + shippedSQL + ` THEN COALESCE(o.shipping_cost_piasters, 0) ELSE 0 END AS ship,
		COALESCE(r.trips, 0) AS trips,
		CASE WHEN o.shipping_billing = 'deduct' THEN GREATEST(COALESCE(l.fees, 0) - COALESCE(o.shipping_cost_piasters, 0), 0) ELSE COALESCE(l.fees, 0) END AS fees,
		COALESCE(g.goods, 0) AS goods
		FROM o LEFT JOIN l ON l.order_id = o.id LEFT JOIN g ON g.order_id = o.id LEFT JOIN r ON r.order_id = o.id)
	`

func (s *Store) breakdown(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Profit) error {
	if err := s.profitDays(ctx, tx, tid, start, end, out); err != nil {
		return err
	}
	if err := s.profitCampaigns(ctx, tx, tid, start, end, out); err != nil {
		return err
	}
	return s.profitCarriers(ctx, tx, tid, start, end, out)
}

func (s *Store) profitDays(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Profit) error {
	rows, err := tx.Query(ctx, perOrderSQL+`SELECT to_char(created_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS d, COUNT(*),
		SUM(income)::bigint, SUM(goods + ship + trips + fees)::bigint FROM po GROUP BY d`, tid, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	byDay := map[string]DayProfit{}
	for rows.Next() {
		var d DayProfit
		if err := rows.Scan(&d.Date, &d.Orders, &d.Income, &d.Costs); err != nil {
			return err
		}
		d.Net = d.Income - d.Costs
		byDay[d.Date] = d
	}
	if err := rows.Err(); err != nil {
		return err
	}
	// Every day of the period, so the chart has no gaps.
	for t := start.In(s.loc); t.Before(end); t = t.AddDate(0, 0, 1) {
		key := t.Format("2006-01-02")
		d, ok := byDay[key]
		if !ok {
			d = DayProfit{Date: key}
		}
		out.Days = append(out.Days, d)
	}
	return nil
}

func (s *Store) profitCampaigns(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Profit) error {
	rows, err := tx.Query(ctx, perOrderSQL+`SELECT platform, campaign, COUNT(*), SUM(income)::bigint, SUM(goods + ship + trips + fees)::bigint
		FROM po GROUP BY 1, 2`, tid, start, end)
	if err != nil {
		return err
	}
	index := map[[2]string]int{}
	for rows.Next() {
		var c CampaignProfit
		if err := rows.Scan(&c.Platform, &c.Campaign, &c.Orders, &c.Income, &c.Costs); err != nil {
			rows.Close()
			return err
		}
		index[[2]string{c.Platform, c.Campaign}] = len(out.Campaigns)
		out.Campaigns = append(out.Campaigns, c)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	// Spend of each campaign, by the period's share of each month (a campaign with spend and no
	// orders still shows: money spent for nothing).
	first, last := start.In(s.loc), end.Add(-time.Second).In(s.loc)
	spend, err := tx.Query(ctx, `SELECT platform, campaign, month, SUM(amount)::bigint FROM ad_spend
		WHERE tenant_id = $1 AND month >= $2 AND month <= $3 GROUP BY 1, 2, 3`, tid, first.Format("2006-01"), last.Format("2006-01"))
	if err != nil {
		return err
	}
	defer spend.Close()
	for spend.Next() {
		var platform, campaign, month string
		var amount money.Piasters
		if err := spend.Scan(&platform, &campaign, &month, &amount); err != nil {
			return err
		}
		share, _ := monthShare(month, start, end, s.loc)
		part := money.Piasters(int64(amount) * int64(share.days) / int64(share.of))
		key := [2]string{platform, campaign}
		i, ok := index[key]
		if !ok {
			i = len(out.Campaigns)
			index[key] = i
			out.Campaigns = append(out.Campaigns, CampaignProfit{Platform: platform, Campaign: campaign})
		}
		out.Campaigns[i].Spend += part
	}
	if err := spend.Err(); err != nil {
		return err
	}
	for i := range out.Campaigns {
		c := &out.Campaigns[i]
		c.Net = c.Income - c.Costs - c.Spend
	}
	return nil
}

func (s *Store) profitCarriers(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Profit) error {
	rows, err := tx.Query(ctx, perOrderSQL+`SELECT carrier, COUNT(*), COUNT(*) FILTER (WHERE delivery_status = 'delivery_refused'),
		SUM(ship)::bigint, SUM(trips)::bigint, SUM(income)::bigint
		FROM po WHERE delivery_status IN `+shippedSQL+` AND carrier <> '' GROUP BY 1 ORDER BY 2 DESC`, tid, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var c CarrierProfit
		if err := rows.Scan(&c.Label, &c.Shipments, &c.Refused, &c.Shipping, &c.ReturnShipping, &c.Income); err != nil {
			return err
		}
		out.Carriers = append(out.Carriers, c)
	}
	return rows.Err()
}
