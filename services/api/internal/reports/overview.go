// Package reports counts the store's figures on the server (owner, 2026-11-29): the home page and
// the reports read GET /admin/reports/overview instead of every order, so a store of any size
// opens fast and every screen shows the same numbers.
package reports

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/money"
)

// Statuses of a finished order the customer received (returns and exchanges included).
const receivedSQL = `('delivered', 'partial_return', 'full_return', 'exchanged')`

// keptSalesSQL gives each received order of the period what the customer kept (owner, 2026-12-14):
// its total less the price of the pieces sent back on a return or exchange (an exchange's new piece
// is the sale of its own order). A full return keeps nothing, so it adds nothing to the sales.
const keptSalesSQL = `WITH o AS (SELECT id, created_at, total_piasters, delivery_status FROM orders
		WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND delivery_status IN ` + receivedSQL + `),
	r AS (SELECT rc.order_id, SUM(ri.quantity * ri.unit_price_piasters) AS value
		FROM return_items ri JOIN return_cases rc ON rc.id = ri.return_case_id
		WHERE ri.tenant_id = $1 AND rc.type IN ('return', 'exchange') AND rc.order_id = ANY(ARRAY(SELECT id FROM o))
		GROUP BY rc.order_id),
	k AS (SELECT o.id, o.created_at, CASE WHEN o.delivery_status = 'full_return' THEN 0 ELSE GREATEST(o.total_piasters - COALESCE(r.value, 0), 0) END AS kept FROM o LEFT JOIN r ON r.order_id = o.id)
	`

// Overview is the store's figures for a period (orders created in it).
type Overview struct {
	From string `json:"from"`
	To   string `json:"to"`

	Orders     int `json:"orders"`
	New        int `json:"new"` // waiting for confirmation
	Confirmed  int `json:"confirmed"`
	Processing int `json:"processing"`
	Shipped    int `json:"shipped"`
	Delivered  int `json:"delivered"` // received, returns and exchanges included
	Refused    int `json:"refused"`
	Returned   int `json:"returned"`
	Cancelled  int `json:"cancelled"`
	Lost       int `json:"lost"`
	// Percent of finished orders the customer received; nil when none finished.
	DeliveryRate *int `json:"deliveryRate"`

	// Sales: what the customers kept of the orders they received (returned pieces taken out).
	Sales money.Piasters `json:"sales"`
	// Money that came in for the period's orders (transfers, cash collected, compensation) less refunds.
	Received money.Piasters `json:"received"`
	// Cash the carriers and couriers still hold for the store (all periods).
	HeldByCarriers money.Piasters `json:"heldByCarriers"`
	// Cash still to collect on orders on their way.
	ToCollect   money.Piasters `json:"toCollect"`
	AverageSale money.Piasters `json:"averageSale"`

	// Confirmation: WhatsApp requests sent (counted by sentAt: a merchant confirming by hand
	// rewrites the channel but the request was still sent), requests the customer answered by
	// confirming, and orders confirmed at once.
	WhatsAppSent      int `json:"whatsappSent"`
	WhatsAppConfirmed int `json:"whatsappConfirmed"`
	AutoConfirmed     int `json:"autoConfirmed"`

	// Today (Cairo): orders created and orders handed to a carrier.
	TodayOrders  int `json:"todayOrders"`
	TodayShipped int `json:"todayShipped"`
	NeedsAction  int `json:"needsAction"`

	Carriers []CarrierRow `json:"carriers"`
	Days     []DayRow     `json:"days"`
	Products []ProductRow `json:"products"`
}

// CarrierRow is one shipping company or courier over the period. Label is the one on its latest
// shipment, and Held sums the cash under every label it used in the period: an order freezes its
// carrier's label at ship time, so a renamed company still collects under its old name.
type CarrierRow struct {
	Carrier   string         `json:"carrier"`
	Label     string         `json:"label"`
	Shipments int            `json:"shipments"`
	OnTheWay  int            `json:"onTheWay"`
	Delivered int            `json:"delivered"`
	Refused   int            `json:"refused"`
	Held      money.Piasters `json:"held"` // cash it holds for the store now
}

// DayRow is one day of the period.
type DayRow struct {
	Date      string         `json:"date"`
	Orders    int            `json:"orders"`
	Delivered int            `json:"delivered"`
	Sales     money.Piasters `json:"sales"`
}

// ProductRow is a product sold in the period (received orders).
type ProductRow struct {
	Name     string         `json:"name"`
	Quantity int            `json:"quantity"`
	Sales    money.Piasters `json:"sales"`
}

// Store reads the figures.
type Store struct {
	pool *pgxpool.Pool
	loc  *time.Location
}

func NewStore(pool *pgxpool.Pool) *Store {
	loc := egypt.Cairo
	return &Store{pool: pool, loc: loc}
}

// Period reads from/to (YYYY-MM-DD, Cairo days, both included); the default is the last 30 days.
func (s *Store) Period(from, to string, now time.Time) (time.Time, time.Time) {
	today := now.In(s.loc)
	end := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, s.loc).AddDate(0, 0, 1)
	start := end.AddDate(0, 0, -30)
	if t, err := time.ParseInLocation("2006-01-02", from, s.loc); err == nil {
		start = t
	}
	if t, err := time.ParseInLocation("2006-01-02", to, s.loc); err == nil {
		end = t.AddDate(0, 0, 1)
	}
	if !end.After(start) {
		end = start.AddDate(0, 0, 1)
	}
	if end.Sub(start) > 400*24*time.Hour {
		start = end.AddDate(0, 0, -400)
	}
	return start, end
}

// Overview counts the figures of the orders created in [start, end).
func (s *Store) Overview(ctx context.Context, tid uuid.UUID, start, end, now time.Time) (Overview, error) {
	out := Overview{From: start.In(s.loc).Format("2006-01-02"), To: end.Add(-time.Second).In(s.loc).Format("2006-01-02"),
		Carriers: []CarrierRow{}, Days: []DayRow{}, Products: []ProductRow{}}
	today := now.In(s.loc)
	dayStart := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, s.loc)
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var finished int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*),
			COUNT(*) FILTER (WHERE delivery_status = 'new'),
			COUNT(*) FILTER (WHERE delivery_status = 'confirmed'),
			COUNT(*) FILTER (WHERE delivery_status = 'processing'),
			COUNT(*) FILTER (WHERE delivery_status = 'shipped'),
			COUNT(*) FILTER (WHERE delivery_status IN `+receivedSQL+`),
			COUNT(*) FILTER (WHERE delivery_status = 'delivery_refused'),
			COUNT(*) FILTER (WHERE delivery_status IN ('partial_return', 'full_return', 'exchanged')),
			COUNT(*) FILTER (WHERE delivery_status = 'cancelled_before_ship'),
			COUNT(*) FILTER (WHERE delivery_status = 'lost'),
			COUNT(*) FILTER (WHERE delivery_status IN `+receivedSQL+` OR delivery_status = 'delivery_refused'),
			COUNT(*) FILTER (WHERE COALESCE(confirmation->>'sentAt', '') <> ''),
			COUNT(*) FILTER (WHERE confirmation->>'channel' = 'whatsapp' AND COALESCE(confirmed_by, '') <> ''),
			COUNT(*) FILTER (WHERE confirmation->>'channel' = 'trusted')
			FROM orders WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND NOT uncounted`, tid, start, end).Scan(
			&out.Orders, &out.New, &out.Confirmed, &out.Processing, &out.Shipped, &out.Delivered, &out.Refused,
			&out.Returned, &out.Cancelled, &out.Lost, &finished, &out.WhatsAppSent, &out.WhatsAppConfirmed, &out.AutoConfirmed); err != nil {
			return err
		}
		if finished > 0 {
			rate := int((float64(out.Delivered)/float64(finished))*100 + 0.5)
			out.DeliveryRate = &rate
		}
		if err := tx.QueryRow(ctx, `SELECT COALESCE(SUM(CASE WHEN l.kind = 'refund' THEN -l.amount_piasters ELSE l.amount_piasters END), 0)::bigint
			FROM order_money_ledger l JOIN orders o ON o.id = l.order_id AND o.tenant_id = $1
			WHERE l.tenant_id = $1 AND o.created_at >= $2 AND o.created_at < $3
			AND l.kind IN ('transfer', 'cod_collected', 'compensation', 'refund')`, tid, start, end).Scan(&out.Received); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `SELECT COALESCE(SUM(amount_piasters) FILTER (WHERE status = 'held'), 0)::bigint,
			COALESCE(SUM(amount_piasters) FILTER (WHERE status = 'out_for_delivery'), 0)::bigint
			FROM collections WHERE tenant_id = $1`, tid).Scan(&out.HeldByCarriers, &out.ToCollect); err != nil {
			return err
		}
		// Today from the date index and needs-action from the kept tab counters (migration 0055), never
		// a pass over all of the store's orders.
		if err := tx.QueryRow(ctx, `SELECT (SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND created_at >= $2 AND NOT uncounted),
			(SELECT COALESCE(SUM(n), 0)::int FROM order_tab_counts WHERE tenant_id = $1 AND needs_action)`, tid, dayStart).Scan(&out.TodayOrders, &out.NeedsAction); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `SELECT COUNT(DISTINCT h.order_id) FROM order_history h
			WHERE h.tenant_id = $1 AND h.kind = 'delivery' AND h.at >= $2 AND h.text LIKE 'سُلّم الطلب إلى %'`, tid, dayStart).Scan(&out.TodayShipped); err != nil {
			return err
		}
		if err := s.carriers(ctx, tx, tid, start, end, &out); err != nil {
			return err
		}
		// The days also give the period's sales, so the orders are read once for both.
		if err := s.days(ctx, tx, tid, start, end, &out); err != nil {
			return err
		}
		if out.Delivered > 0 {
			out.AverageSale = out.Sales / money.Piasters(out.Delivered)
		}
		return s.products(ctx, tx, tid, start, end, &out)
	})
	return out, err
}

func (s *Store) carriers(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Overview) error {
	held, err := s.heldByHolder(ctx, tx, tid)
	if err != nil {
		return err
	}
	rows, err := tx.Query(ctx, `SELECT o.carrier, (array_agg(o.carrier_label ORDER BY o.created_at DESC))[1],
		array_agg(DISTINCT o.carrier_label), COUNT(*),
		COUNT(*) FILTER (WHERE o.delivery_status = 'shipped'),
		COUNT(*) FILTER (WHERE o.delivery_status IN `+receivedSQL+`),
		COUNT(*) FILTER (WHERE o.delivery_status = 'delivery_refused')
		FROM orders o WHERE o.tenant_id = $1 AND o.created_at >= $2 AND o.created_at < $3 AND o.carrier <> ''
		AND o.delivery_status IN ('shipped', 'delivered', 'partial_return', 'full_return', 'exchanged', 'delivery_refused', 'lost')
		GROUP BY o.carrier ORDER BY COUNT(*) DESC LIMIT 30`, tid, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var c CarrierRow
		var labels []string
		if err := rows.Scan(&c.Carrier, &c.Label, &labels, &c.Shipments, &c.OnTheWay, &c.Delivered, &c.Refused); err != nil {
			return err
		}
		for _, holder := range labels {
			c.Held += held[holder]
		}
		out.Carriers = append(out.Carriers, c)
	}
	return rows.Err()
}

// heldByHolder sums the cash every holder keeps for the store now (one scan for all carriers).
func (s *Store) heldByHolder(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (map[string]money.Piasters, error) {
	rows, err := tx.Query(ctx, `SELECT COALESCE(holder, ''), COALESCE(SUM(amount_piasters), 0)::bigint FROM collections
		WHERE tenant_id = $1 AND status = 'held' GROUP BY holder`, tid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]money.Piasters{}
	for rows.Next() {
		var holder string
		var amount money.Piasters
		if err := rows.Scan(&holder, &amount); err != nil {
			return nil, err
		}
		out[holder] = amount
	}
	return out, rows.Err()
}

func (s *Store) days(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Overview) error {
	// Each order of the period is read once: counted, and when received, what the customer kept
	// (as keptSalesSQL: its total less what came back, nothing on a full return).
	rows, err := tx.Query(ctx, `WITH o AS (SELECT id, created_at, total_piasters, delivery_status,
			delivery_status IN `+receivedSQL+` AS got FROM orders
			WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND NOT uncounted),
		r AS (SELECT rc.order_id, SUM(ri.quantity * ri.unit_price_piasters) AS value
			FROM return_items ri JOIN return_cases rc ON rc.id = ri.return_case_id
			WHERE ri.tenant_id = $1 AND rc.type IN ('return', 'exchange') AND rc.order_id = ANY(ARRAY(SELECT id FROM o WHERE got))
			GROUP BY rc.order_id)
		SELECT to_char(o.created_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS d, COUNT(*), COUNT(*) FILTER (WHERE o.got),
			COALESCE(SUM(CASE WHEN NOT o.got OR o.delivery_status = 'full_return' THEN 0
				ELSE GREATEST(o.total_piasters - COALESCE(r.value, 0), 0) END), 0)::bigint
		FROM o LEFT JOIN r ON r.order_id = o.id GROUP BY d ORDER BY d`, tid, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	byDay := map[string]DayRow{}
	for rows.Next() {
		var d DayRow
		if err := rows.Scan(&d.Date, &d.Orders, &d.Delivered, &d.Sales); err != nil {
			return err
		}
		byDay[d.Date] = d
		out.Sales += d.Sales
	}
	if err := rows.Err(); err != nil {
		return err
	}
	// Every day of the period, so a chart has no gaps.
	for t := start.In(s.loc); t.Before(end); t = t.AddDate(0, 0, 1) {
		key := t.Format("2006-01-02")
		d, ok := byDay[key]
		if !ok {
			d = DayRow{Date: key}
		}
		out.Days = append(out.Days, d)
	}
	return nil
}

func (s *Store) products(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *Overview) error {
	// Pieces the customers kept: sold less sent back on a return or exchange, by product name.
	rows, err := tx.Query(ctx, `WITH o AS (SELECT id FROM orders
			WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND delivery_status IN `+receivedSQL+`),
		moves AS (SELECT i.name, i.quantity AS q, i.quantity * i.unit_price_piasters AS v FROM order_items i
				WHERE i.tenant_id = $1 AND i.order_id = ANY(ARRAY(SELECT id FROM o))
			UNION ALL SELECT ri.name, -ri.quantity, -(ri.quantity * ri.unit_price_piasters)
				FROM return_items ri JOIN return_cases rc ON rc.id = ri.return_case_id
				WHERE ri.tenant_id = $1 AND rc.type IN ('return', 'exchange') AND rc.order_id = ANY(ARRAY(SELECT id FROM o)))
		SELECT name, SUM(q)::int, SUM(v)::bigint FROM moves GROUP BY name HAVING SUM(q) > 0
		ORDER BY SUM(q) DESC, name LIMIT 10`, tid, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var p ProductRow
		if err := rows.Scan(&p.Name, &p.Quantity, &p.Sales); err != nil {
			return err
		}
		out.Products = append(out.Products, p)
	}
	return rows.Err()
}

// Handler serves GET /admin/reports/overview?from=&to= (reports.view).
type Handler struct{ store *Store }

func NewHandler(store *Store) *Handler { return &Handler{store: store} }

func (h *Handler) Routes(r chi.Router) {
	r = r.With(db.HeavyGuard(h.store.pool))
	r.Get("/reports/overview", h.overview)
	r.Get("/reports/money", h.money)
	r.Get("/reports/profit", h.profit)
	r.Get("/reports/insights", h.insights)
}

// periodOf reads ?from=&to=, refusing a date that is not a date instead of silently
// reporting a different period than the one asked for.
func (h *Handler) periodOf(w http.ResponseWriter, r *http.Request) (time.Time, time.Time, bool) {
	from, to := r.URL.Query().Get("from"), r.URL.Query().Get("to")
	for _, d := range []string{from, to} {
		if d != "" {
			if _, err := time.ParseInLocation("2006-01-02", d, h.store.loc); err != nil {
				httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "اكتب التاريخ بصيغة سنة-شهر-يوم.", nil)
				return time.Time{}, time.Time{}, false
			}
		}
	}
	start, end := h.store.Period(from, to, time.Now())
	return start, end, true
}

func (h *Handler) overview(w http.ResponseWriter, r *http.Request) {
	now := time.Now()
	start, end, ok := h.periodOf(w, r)
	if !ok {
		return
	}
	o, err := h.store.Overview(r.Context(), auth.TenantID(r), start, end, now)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": o})
}
