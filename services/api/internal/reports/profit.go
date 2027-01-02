package reports

import (
	"context"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/ads"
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
//   - Ads: the period's ad spend, as Meta says it or typed by the merchant (ads.SpendBetween).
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
	AdsNeedRate          bool           `json:"adsNeedRate"`          // Meta's spend is in another currency with no rate set, so not in Ads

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

// Statuses whose goods left the store for good (received ones; lost ones are gone too).
const keptSQL = `('delivered', 'partial_return', 'full_return', 'exchanged', 'lost')`

// Statuses of an order handed to a carrier.
const shippedSQL = `('shipped', 'delivered', 'delivery_refused', 'partial_return', 'full_return', 'exchanged', 'lost')`

func (s *Store) Profit(ctx context.Context, tid uuid.UUID, start, end time.Time) (Profit, error) {
	out := Profit{From: start.In(s.loc).Format("2006-01-02"), To: end.Add(-time.Second).In(s.loc).Format("2006-01-02"), Products: []ProductProfit{},
		Days: []DayProfit{}, Campaigns: []CampaignProfit{}, Carriers: []CarrierProfit{}}
	err := db.WithTenantReport(ctx, s.pool, tid, func(tx pgx.Tx) error {
		from, to := start.In(s.loc).Format("2006-01-02"), end.In(s.loc).Format("2006-01-02")
		if err := tx.QueryRow(ctx, `SELECT
			COALESCE(SUM(quantity * unit_cost_piasters) FILTER (WHERE status = 'written_off'), 0)::bigint,
			COALESCE(SUM(quantity * unit_cost_piasters) FILTER (WHERE status = 'pending'), 0)::bigint
			FROM damaged_items WHERE tenant_id = $1 AND source = 'warehouse' AND item_date >= $2 AND item_date < $3`,
			tid, from, to).Scan(&out.Damaged, &out.DamagedPending); err != nil {
			return err
		}
		spends, partial, err := ads.SpendBetween(ctx, tx, tid, start, end, time.Now())
		if err != nil {
			return err
		}
		out.AdsPartial = partial
		for _, x := range spends {
			out.Ads += x.Amount
			out.AdsNeedRate = out.AdsNeedRate || x.NeedsRate
		}
		return s.breakdown(ctx, tx, tid, start, end, spends, &out)
	})
	if err != nil {
		return out, err
	}
	out.Income = out.Received + out.ReturnCharges
	out.Costs = out.Goods + out.Shipping + out.ReturnShipping + out.Fees + out.Damaged + out.Ads
	out.Net = out.Income - out.Costs
	return out, nil
}

// Never kept: the ad spend in it changes without growing the store's version (events.offStore).
func (h *Handler) profit(w http.ResponseWriter, r *http.Request) {
	h.answer(w, r, "profit", false, func(ctx context.Context, tid uuid.UUID, start, end time.Time) (any, error) {
		return h.store.Profit(ctx, tid, start, end)
	})
}
