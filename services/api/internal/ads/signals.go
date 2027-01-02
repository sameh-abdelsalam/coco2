package ads

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
)

// SignalWindow: only orders placed in this window get signals. A delivery may take weeks, and its
// signals count when it happens (the purchase too, when it counts at delivery).
const SignalWindow = 45 * 24 * time.Hour

// changeWindow: only orders that changed this lately are looked at, and a purchase that counts at the
// order only when it was placed this lately, so turning tracking on never floods a platform with old orders.
const changeWindow = 7 * 24 * time.Hour

// statuses that mean the order was confirmed, or delivered (returns and exchanges were delivered first).
var (
	confirmedStatuses = map[string]bool{"confirmed": true, "processing": true, "shipped": true, "delivered": true, "partial_return": true, "full_return": true, "exchanged": true}
	deliveredStatuses = map[string]bool{"delivered": true, "partial_return": true, "full_return": true, "exchanged": true}
	failedStatuses    = map[string]bool{"delivery_refused": true, "cancelled_before_ship": true}
)

// Cleanup deletes answered events older than 90 days, long past SignalWindow, so nothing deleted can
// be queued again. Runs hourly in the worker.
func Cleanup(ctx context.Context, pool *pgxpool.Pool) error {
	return db.CleanStores(ctx, pool, `DELETE FROM ad_events WHERE tenant_id = $1 AND status <> 'pending' AND created_at < NOW() - INTERVAL '90 days'`)
}

type orderRow struct {
	id                             uuid.UUID
	number, status, paymentStatus  string
	plan, name, phone, governorate string
	total                          int64
	createdAt                      time.Time
	attribution, ip, ua            string
	attr                           map[string]string
}

// sends says whether any platform gets events from the server.
func (c Config) sends() bool {
	return slices.ContainsFunc(Platforms, c.SendsFromServer)
}

// AllFromServer reports whether the server reports every pixel the store uses, so an order's purchase
// may wait for the server instead of the browser.
func (c Config) AllFromServer() bool {
	return !slices.ContainsFunc(Platforms, func(p string) bool {
		px := c.Pixel(p)
		return px.Enabled && px.ID != "" && !c.SendsFromServer(p)
	})
}

// QueueSignals queues the order signals that became true since the last run: the purchase at the
// moment the merchant chose, and the confirmed, delivered and paid-online events they turned on.
// Each (order, signal) is recorded in ad_signals, so it is queued once whatever moved the order.
func QueueSignals(ctx context.Context, tx pgx.Tx, tid uuid.UUID, cfg Config, now time.Time) error {
	if !cfg.sends() {
		return nil
	}
	// Only orders changed since the last run (with a minute of overlap; ad_signals keeps each signal
	// once), instead of the whole week every 15 seconds (audit A59).
	var since time.Time
	if err := tx.QueryRow(ctx, `SELECT checked_at FROM ad_signal_marks WHERE tenant_id = $1`, tid).Scan(&since); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO ad_signal_marks (tenant_id, checked_at) VALUES ($1, $2)
		ON CONFLICT (tenant_id) DO UPDATE SET checked_at = EXCLUDED.checked_at`, tid, now); err != nil {
		return err
	}
	since = since.Add(-time.Minute)
	if oldest := now.Add(-changeWindow); since.Before(oldest) {
		since = oldest
	}
	rows, err := tx.Query(ctx, `SELECT o.id, o.order_number, o.delivery_status, o.payment_status, o.payment_plan, o.customer_name,
			o.customer_phone, o.customer_governorate, o.total_piasters, o.created_at,
			COALESCE(c.attribution::text, '{}'), COALESCE(c.client_ip, ''), COALESCE(c.user_agent, '')
		FROM orders o LEFT JOIN storefront_carts c ON c.tenant_id = o.tenant_id AND c.order_id = o.id
		WHERE o.tenant_id = $1 AND o.channel = 'store' AND NOT o.uncounted AND o.created_at > $2 AND o.updated_at > $3`, tid, now.Add(-SignalWindow), since)
	if err != nil {
		return err
	}
	var list []orderRow
	for rows.Next() {
		var o orderRow
		if err := rows.Scan(&o.id, &o.number, &o.status, &o.paymentStatus, &o.plan, &o.name, &o.phone, &o.governorate, &o.total, &o.createdAt,
			&o.attribution, &o.ip, &o.ua); err != nil {
			rows.Close()
			return err
		}
		_ = json.Unmarshal([]byte(o.attribution), &o.attr)
		list = append(list, o)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, o := range list {
		want := wantedSignals(o, cfg, now)
		for signal, events := range want {
			tag, err := tx.Exec(ctx, `INSERT INTO ad_signals (tenant_id, order_id, signal) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, tid, o.id, signal)
			if err != nil {
				return err
			}
			if tag.RowsAffected() == 0 {
				continue
			}
			for _, name := range events {
				ev, err := orderEvent(ctx, tx, tid, o, name, now)
				if err != nil {
					return err
				}
				if err := Enqueue(ctx, tx, tid, cfg, ev); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

// wantedSignals is the signals of one order that queue an event under the store's current
// switches. A signal whose event is switched off is NOT recorded: recording it consumed it for
// ever, so turning the switch on later (while the order still moved) never sent anything.
func wantedSignals(o orderRow, cfg Config, now time.Time) map[string][]string {
	want := map[string][]string{}
	add := func(signal, event string) { want[signal] = append(want[signal], event) }
	if cfg.PurchaseAt == "ordered" && o.createdAt.After(now.Add(-changeWindow)) {
		add("placed", Purchase)
	}
	if confirmedStatuses[o.status] {
		if cfg.ConfirmedOrders {
			add("confirmed", OrderConfirmed)
		}
		if cfg.PurchaseAt == "confirmed" {
			add("confirmed", Purchase)
		}
	}
	if deliveredStatuses[o.status] {
		if cfg.DeliveredOrders {
			add("delivered", OrderDelivered)
		}
		if cfg.PurchaseAt == "delivered" {
			add("delivered", Purchase)
		}
	}
	if o.plan == "wallet" && o.paymentStatus == "paid" && cfg.OnlinePaidOrders {
		add("paid", OrderPaid)
	}
	if failedStatuses[o.status] && cfg.PurchaseAt == "ordered" {
		add("refund", OrderRefund)
	}
	return want
}

// orderEvent builds the event of an order. The purchase uses the id the store's browser pixel uses
// ("purchase-<order number>"), so the platform counts the order once.
func orderEvent(ctx context.Context, tx pgx.Tx, tid uuid.UUID, o orderRow, name string, now time.Time) (Event, error) {
	id := "purchase-" + o.number
	if name != Purchase {
		id = name + "-" + o.number
	}
	fn, ln := NameHashes(o.name)
	ev := Event{Name: name, EventID: id, Time: now, URL: o.attr["landingPage"], Value: float64(o.total) / 100, Currency: "EGP", OrderNumber: o.number,
		User: User{PhoneHash: HashPhone(o.phone), FirstNameHash: fn, LastNameHash: ln, CityHash: Hash(o.governorate), ExternalIDHash: HashPhone(o.phone),
			IP: o.ip, UserAgent: o.ua, Fbp: o.attr["fbp"], Fbc: o.attr["fbc"], Ttp: o.attr["ttp"], Ttclid: o.attr["ttclid"], Sccid: o.attr["sccid"],
			Gclid: o.attr["gclid"], GaClientID: o.attr["gaClientId"]}}
	if name == Purchase && o.createdAt.After(now.Add(-time.Hour)) {
		ev.Time = o.createdAt
	}
	// The item id is the variant id, the same id the catalog feed publishes (g:id): the product
	// name never matched a catalog item, so catalog ads learned nothing from the purchase.
	rows, err := tx.Query(ctx, `SELECT COALESCE(variant_id::text, ''), name, unit_price_piasters, quantity FROM order_items WHERE tenant_id = $1 AND order_id = $2 ORDER BY position`, tid, o.id)
	if err != nil {
		return ev, err
	}
	defer rows.Close()
	for rows.Next() {
		var it Item
		var price int64
		if err := rows.Scan(&it.ID, &it.Name, &price, &it.Quantity); err != nil {
			return ev, err
		}
		if it.ID == "" {
			it.ID = it.Name // a manual item with no variant: the name is all there is
		}
		it.Price = float64(price) / 100
		ev.Items = append(ev.Items, it)
	}
	return ev, rows.Err()
}
