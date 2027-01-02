package storefront

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/platform/money"
)

// Abandoned carts and their WhatsApp recovery messages (owner, 2026-11-28).
//
// coco-worker calls SweepCarts once a minute. For every active store it:
//  1. registers store carts that have a phone and no order and stayed idle for the merchant's
//     wait (RecoverySettings.AbandonAfterMinutes) as abandoned carts, with their value, step,
//     source and score, and keeps them up to date while the customer comes back;
//  2. marks a cart recovered when it became an order: "recovered_whatsapp" after a message,
//     otherwise "recovered_self", with the order's total;
//  3. when the messages are on and WhatsApp is linked, queues each due message (up to three) with
//     a link that reopens the same cart, respecting quiet hours, the weekly limit per phone and
//     the minimum delivery rate. Carts idle for longer than SendWindow get nothing.

// SendWindow is the longest delay a message may have, and the oldest cart a message is sent for; a
// message due near its end still has a day to go (the quiet hours, a pass that came late).
const SendWindow = 3 * 24 * time.Hour

// sentColumns are the abandoned_carts columns that record each message.
var sentColumns = []string{"first_sent_at", "second_sent_at", "third_sent_at"}

// abandonedItem is one line as the abandoned carts page shows it (prices in pounds).
type abandonedItem struct {
	Name      string  `json:"name"`
	Variant   string  `json:"variant,omitempty"`
	Quantity  int     `json:"quantity"`
	UnitPrice float64 `json:"unitPrice"`
}

// SweepCarts runs the three steps above for every active store. A suspended or maintenance
// store's link opens nothing (the storefront refuses it, like its store key), so its carts wait
// and its customers get no messages until the store is active again.
func (s *Service) SweepCarts(ctx context.Context) error {
	rows, err := s.pool.Query(ctx, `SELECT t.id FROM tenants t WHERE t.status = 'active' AND `+db.StoreOpen+``)
	if err != nil {
		return err
	}
	var list []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		list = append(list, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	return errors.Join(db.EachStore(ctx, "carts store", list, func(ctx context.Context, tid uuid.UUID) error {
		return s.sweepTenant(ctx, tid, time.Now())
	})...)
}

// recoverySettings reads the store's setting, complete (defaults for what is missing).
func recoverySettings(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (RecoverySettings, error) {
	set := DefaultRecoverySettings()
	var raw []byte
	err := tx.QueryRow(ctx, `SELECT cart_recovery FROM store_settings WHERE tenant_id = $1`, tid).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return set, nil
	}
	if err != nil {
		return set, err
	}
	if len(raw) > 0 && string(raw) != "{}" {
		set = RecoverySettings{}
		if err := json.Unmarshal(raw, &set); err != nil {
			return set, err
		}
	}
	return set.Normalize(), nil
}

func (s *Service) sweepTenant(ctx context.Context, tid uuid.UUID, now time.Time) error {
	err := s.sweepWith(ctx, tid, now, nil)
	if !errors.Is(err, errNeedCatalog) {
		return err
	}
	products, categories, err := s.catalogData(ctx, tid)
	if err != nil {
		return err
	}
	return s.sweepWith(ctx, tid, now, &catalogSnapshot{products: products, categories: categories})
}

// errNeedCatalog: the pass found a cart to work on and needs the store's catalog. Most minutes find
// none, and reading every store's catalog each minute was the worker's heaviest read (2026-12-21).
var errNeedCatalog = errors.New("carts sweep: catalog needed")

func (s *Service) sweepWith(ctx context.Context, tid uuid.UUID, now time.Time, cat *catalogSnapshot) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		set, err := recoverySettings(ctx, tx, tid)
		if err != nil {
			return err
		}
		found, err := registerAbandoned(ctx, tx, tid, now, set, cat)
		if err != nil {
			return err
		}
		// Ordered carts are marked at checkout; this finds the ones a held order kept back until it was released.
		recovered, err := recoverCarts(ctx, tx, tid, now, uuid.Nil)
		if err != nil {
			return err
		}
		// The abandoned carts list follows live, only when this pass changed it (it runs every minute).
		if found > 0 || recovered > 0 {
			if err := events.Notify(ctx, tx, tid, "carts.changed", nil); err != nil {
				return err
			}
		}
		return s.sendRecovery(ctx, tx, tid, now, set, cat)
	})
}

// recoverCarts marks the abandoned carts that became orders: one cart, at its checkout (owner, 2027-01-02:
// the list showed it abandoned for up to a minute after the order), or every cart of the store (uuid.Nil).
func recoverCarts(ctx context.Context, tx pgx.Tx, tid uuid.UUID, now time.Time, cart uuid.UUID) (int, error) {
	one, args := "", []any{tid, now}
	if cart != uuid.Nil {
		one, args = " AND a.cart_id = $3", append(args, cart)
	}
	// "After a WhatsApp message" only when a recovery message really reached WhatsApp before the
	// order: a message that was only queued, or failed (a number not on WhatsApp), does not count
	// (third live review, H-6, 2026-11-30). Any message the store sends counts, not just the
	// first: the bound is the earliest recorded send (the first, or the second when the store
	// turned the first message off).
	rows, err := tx.Query(ctx, `UPDATE abandoned_carts a
			SET status = CASE WHEN COALESCE(a.first_sent_at, a.second_sent_at, a.third_sent_at) IS NOT NULL AND EXISTS (
					SELECT 1 FROM whatsapp_outbox w WHERE w.tenant_id = $1 AND w.kind = 'cart_recovery'
						AND w.status = 'sent' AND w.phone IN ('2' || a.phone, a.phone)
						AND w.created_at >= COALESCE(a.first_sent_at, a.second_sent_at, a.third_sent_at) - INTERVAL '1 minute'
						AND w.created_at <= COALESCE((SELECT o.created_at FROM orders o WHERE o.tenant_id = $1 AND o.id = c.order_id), $2))
				THEN 'recovered_whatsapp' ELSE 'recovered_self' END,
			    order_number = c.order_number, recovered_at = $2,
			    recovered_total = COALESCE((SELECT o.total_piasters FROM orders o WHERE o.tenant_id = $1 AND o.id = c.order_id), 0)
		FROM storefront_carts c
		WHERE a.tenant_id = $1 AND c.tenant_id = $1 AND a.cart_id = c.id AND a.status = 'abandoned' AND c.order_id IS NOT NULL`+one+`
			AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = $1 AND o.id = c.order_id AND o.uncounted)
		RETURNING a.id::text, c.order_id::text, c.order_number, a.customer_name, a.status = 'recovered_whatsapp'`, args...)
	if err != nil {
		return 0, err
	}
	type back struct {
		Cart, Order, Number, Customer string
		Messaged                      bool
	}
	recovered, err := pgx.CollectRows(rows, pgx.RowToStructByPos[back])
	if err != nil {
		return 0, err
	}
	for _, b := range recovered {
		// A customer who came back alone is an order like any other, already told as one.
		if !b.Messaged {
			continue
		}
		if err := notify.AddInTx(ctx, tx, tid, notify.KindCartRecovered, "سلة متروكة أصبحت طلبًا: "+b.Number,
			"أكمل "+b.Customer+" طلبه بعد رسالة التذكير.", "/orders/"+b.Order, "cart:"+b.Cart); err != nil {
			return 0, err
		}
	}
	return len(recovered), nil
}

// cartScore ranks who to follow up first (0 to 100): the customer's delivery rate (half), the
// cart value up to 2,000 ج.م (40%) and how far they got in the checkout (10%).
func cartScore(value money.Piasters, deliveryRate int, step string) int {
	v := value.EGP() / 2000
	if v > 1 {
		v = 1
	}
	stepPart := map[string]float64{"cart": 0, "details": 0.4, "shipping": 0.7, "payment": 1}[step]
	return int(float64(deliveryRate)*0.5 + v*40 + stepPart*10 + 0.5)
}

// deliveryRate is the customer's share of delivered orders among finished ones (%); a customer with
// no finished order counts as 70 (neutral). known reports whether they finished any order.
func deliveryRate(ctx context.Context, tx pgx.Tx, tid uuid.UUID, phone string) (rate int, known bool, err error) {
	r, err := customers.RatingOf(ctx, tx, tid, phone)
	if err != nil || r.Rate == nil {
		return 70, false, err
	}
	return *r.Rate, true, nil
}

// registerAbandoned adds the idle carts with a phone and refreshes those the customer came back to.
func registerAbandoned(ctx context.Context, tx pgx.Tx, tid uuid.UUID, now time.Time, set RecoverySettings, cat *catalogSnapshot) (int, error) {
	rows, err := tx.Query(ctx, `SELECT c.id, c.customer_name, c.customer_phone, c.items, c.updated_at, c.step, c.attribution, c.governorate
		FROM storefront_carts c
		LEFT JOIN abandoned_carts a ON a.tenant_id = c.tenant_id AND a.cart_id = c.id
		WHERE c.tenant_id = $1 AND c.order_id IS NULL AND c.customer_phone <> '' AND jsonb_array_length(c.items) > 0
		  AND c.updated_at <= $2 AND ((a.id IS NULL AND (c.dropped_at IS NULL OR c.updated_at > c.dropped_at))
			OR (a.status = 'abandoned' AND c.updated_at > a.last_activity))`,
		tid, now.Add(-time.Duration(set.AbandonAfterMinutes)*time.Minute))
	if err != nil {
		return 0, err
	}
	type found struct {
		id                     uuid.UUID
		name, phone, step, gov string
		items, attribution     []byte
		updated                time.Time
	}
	var list []found
	for rows.Next() {
		var f found
		if err := rows.Scan(&f.id, &f.name, &f.phone, &f.items, &f.updated, &f.step, &f.attribution, &f.gov); err != nil {
			rows.Close()
			return 0, err
		}
		list = append(list, f)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}
	if len(list) > 0 && cat == nil {
		return 0, errNeedCatalog
	}
	for _, f := range list {
		var items []CartItem
		if err := json.Unmarshal(f.items, &items); err != nil {
			return 0, err
		}
		_, view, _ := resolve(items, cat.products, cat.categories)
		out := make([]abandonedItem, 0, len(view))
		var value money.Piasters
		for _, l := range view {
			out = append(out, abandonedItem{Name: l.Name, Variant: l.VariantName, Quantity: l.Quantity, UnitPrice: l.UnitPrice.EGP()})
			value += l.LineTotal
		}
		itemsJSON, err := json.Marshal(out)
		if err != nil {
			return 0, err
		}
		phone := customers.NormalizePhone(f.phone)
		rate, _, err := deliveryRate(ctx, tx, tid, phone)
		if err != nil {
			return 0, err
		}
		name := strings.TrimSpace(f.name)
		if name == "" {
			name = "عميل"
		}
		source := attributionPlatform(f.attribution)
		if _, err := tx.Exec(ctx, `INSERT INTO abandoned_carts (tenant_id, cart_id, customer_name, phone, items, last_activity, status,
				value, step, attribution, governorate, score, source)
				VALUES ($1, $2, $3, $4, $5::jsonb, $6, 'abandoned', $7, $8, $9::jsonb, $10, $11, $12)
			ON CONFLICT (tenant_id, cart_id) WHERE cart_id IS NOT NULL DO UPDATE
				SET customer_name = EXCLUDED.customer_name, phone = EXCLUDED.phone, items = EXCLUDED.items, last_activity = EXCLUDED.last_activity,
				    value = EXCLUDED.value, step = EXCLUDED.step, attribution = EXCLUDED.attribution, governorate = EXCLUDED.governorate,
				    score = EXCLUDED.score, source = EXCLUDED.source`,
			tid, f.id, name, phone, string(itemsJSON), f.updated, int64(value), f.step, string(f.attribution), f.gov,
			cartScore(value, rate, f.step), source); err != nil {
			return 0, err
		}
	}
	return len(list), nil
}

// attributionPlatform is the ad platform a saved visit source points to ("" when none).
func attributionPlatform(raw []byte) string {
	var a Attribution
	if len(raw) == 0 || json.Unmarshal(raw, &a) != nil {
		return ""
	}
	return a.Platform()
}
