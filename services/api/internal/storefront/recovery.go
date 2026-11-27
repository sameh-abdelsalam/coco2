package storefront

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/customers"
	"koko/services/api/internal/db"
	"koko/services/api/internal/discounts"
	"koko/services/api/internal/orders"
)

// Abandoned carts and their WhatsApp recovery messages (storefront plan S4), run by koko-worker on
// every sweep:
//  1. A store cart with the customer's phone, at least one product and no order, idle for
//     AbandonAfter, becomes an abandoned cart (one per store cart, kept up to date while the
//     customer comes back to it).
//  2. When that cart becomes an order, the abandoned cart is marked recovered: after a recovery
//     message "recovered_whatsapp", otherwise "recovered_self".
//  3. With recovery turned on and WhatsApp linked, the first and second messages go to the
//     WhatsApp outbox after their delays from the last activity, the second one with the chosen
//     discount code when the merchant asked for it. Carts idle for longer than SendWindow are
//     never messaged, so turning recovery on later does not message old carts.

// AbandonAfter is how long a cart with a phone stays idle before it counts as abandoned.
const AbandonAfter = 15 * time.Minute

// SendWindow is the oldest last activity a recovery message is still sent for.
const SendWindow = 3 * 24 * time.Hour

// Default texts, the same as DEFAULT_FIRST and DEFAULT_SECOND in the dashboard (carts-config.ts).
const (
	DefaultFirstRecovery  = "مرحبًا {name}، لاحظنا أنك تركت منتجات في سلتك في {store}. أكمل طلبك من هنا: {link}"
	DefaultSecondRecovery = "مرحبًا {name}، ما زالت منتجاتك محجوزة لك في {store}. أكمل طلبك الآن: {link}"
)

// RecoveryMessage is one of the two messages; an empty text means the default.
type RecoveryMessage struct {
	DelayMinutes int    `json:"delayMinutes"`
	Text         string `json:"text"`
}

// RecoverySettings mirror RecoverySettings in abandoned-carts-store.ts (store_settings.cart_recovery).
type RecoverySettings struct {
	Enabled    bool            `json:"enabled"`
	First      RecoveryMessage `json:"first"`
	Second     RecoveryMessage `json:"second"`
	SendCoupon bool            `json:"sendCoupon"`
	CouponID   string          `json:"couponId,omitempty"`
}

// DefaultRecoverySettings are what a store that never saved any gets: off, 30 minutes, then a day.
func DefaultRecoverySettings() RecoverySettings {
	return RecoverySettings{First: RecoveryMessage{DelayMinutes: 30}, Second: RecoveryMessage{DelayMinutes: 1440}}
}

// abandonedItem is one line as the abandoned carts page shows it (prices in pounds).
type abandonedItem struct {
	Name      string  `json:"name"`
	Variant   string  `json:"variant,omitempty"`
	Quantity  int     `json:"quantity"`
	UnitPrice float64 `json:"unitPrice"`
}

// SweepCarts runs the three steps above for every store.
func (s *Service) SweepCarts(ctx context.Context, storeHost string) error {
	rows, err := s.pool.Query(ctx, `SELECT id, slug FROM tenants`)
	if err != nil {
		return err
	}
	type tenant struct {
		id   uuid.UUID
		slug string
	}
	var list []tenant
	for rows.Next() {
		var t tenant
		if err := rows.Scan(&t.id, &t.slug); err != nil {
			rows.Close()
			return err
		}
		list = append(list, t)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	var errs []error
	for _, t := range list {
		if err := s.sweepTenant(ctx, t.id, "https://"+storeHost+"/store/"+t.slug, time.Now()); err != nil {
			errs = append(errs, fmt.Errorf("tenant %s: %w", t.id, err))
		}
	}
	return errors.Join(errs...)
}

func (s *Service) sweepTenant(ctx context.Context, tid uuid.UUID, storeLink string, now time.Time) error {
	products, categories, err := s.catalogData(ctx, tid)
	if err != nil {
		return err
	}
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := registerAbandoned(ctx, tx, tid, now, func(raw []byte) ([]byte, error) {
			var items []CartItem
			if err := json.Unmarshal(raw, &items); err != nil {
				return nil, err
			}
			_, view, _ := resolve(items, products, categories)
			out := make([]abandonedItem, 0, len(view))
			for _, l := range view {
				out = append(out, abandonedItem{Name: l.Name, Variant: l.VariantName, Quantity: l.Quantity, UnitPrice: l.UnitPrice.EGP()})
			}
			return json.Marshal(out)
		}); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE abandoned_carts a
				SET status = CASE WHEN a.first_sent_at IS NOT NULL THEN 'recovered_whatsapp' ELSE 'recovered_self' END,
				    order_number = c.order_number
			FROM storefront_carts c
			WHERE a.tenant_id = $1 AND c.tenant_id = $1 AND a.cart_id = c.id AND a.status = 'abandoned' AND c.order_id IS NOT NULL`, tid); err != nil {
			return err
		}
		return s.sendRecovery(ctx, tx, tid, storeLink, now)
	})
}

// registerAbandoned adds the idle carts with a phone and refreshes those the customer came back to.
func registerAbandoned(ctx context.Context, tx pgx.Tx, tid uuid.UUID, now time.Time, toItems func([]byte) ([]byte, error)) error {
	rows, err := tx.Query(ctx, `SELECT c.id, c.customer_name, c.customer_phone, c.items, c.updated_at
		FROM storefront_carts c
		LEFT JOIN abandoned_carts a ON a.tenant_id = c.tenant_id AND a.cart_id = c.id
		WHERE c.tenant_id = $1 AND c.order_id IS NULL AND c.customer_phone <> '' AND jsonb_array_length(c.items) > 0
		  AND c.updated_at <= $2 AND (a.id IS NULL OR (a.status = 'abandoned' AND c.updated_at > a.last_activity))`,
		tid, now.Add(-AbandonAfter))
	if err != nil {
		return err
	}
	type found struct {
		id          uuid.UUID
		name, phone string
		items       []byte
		updated     time.Time
	}
	var list []found
	for rows.Next() {
		var f found
		if err := rows.Scan(&f.id, &f.name, &f.phone, &f.items, &f.updated); err != nil {
			rows.Close()
			return err
		}
		list = append(list, f)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, f := range list {
		items, err := toItems(f.items)
		if err != nil {
			return err
		}
		name := strings.TrimSpace(f.name)
		if name == "" {
			name = "عميل"
		}
		if _, err := tx.Exec(ctx, `INSERT INTO abandoned_carts (tenant_id, cart_id, customer_name, phone, items, last_activity, status)
				VALUES ($1, $2, $3, $4, $5::jsonb, $6, 'abandoned')
			ON CONFLICT (tenant_id, cart_id) WHERE cart_id IS NOT NULL DO UPDATE
				SET customer_name = EXCLUDED.customer_name, phone = EXCLUDED.phone, items = EXCLUDED.items, last_activity = EXCLUDED.last_activity`,
			tid, f.id, name, customers.NormalizePhone(f.phone), string(items), f.updated); err != nil {
			return err
		}
	}
	return nil
}

// sendRecovery queues the due first and second messages when recovery is on and WhatsApp is linked.
func (s *Service) sendRecovery(ctx context.Context, tx pgx.Tx, tid uuid.UUID, storeLink string, now time.Time) error {
	set := DefaultRecoverySettings()
	var raw []byte
	var storeName, linkState string
	err := tx.QueryRow(ctx, `SELECT s.cart_recovery, COALESCE(s.store->>'name', ''), COALESCE(l.state, '')
		FROM store_settings s LEFT JOIN whatsapp_links l ON l.tenant_id = s.tenant_id WHERE s.tenant_id = $1`, tid).Scan(&raw, &storeName, &linkState)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &set); err != nil {
			return err
		}
	}
	// A linked number that is only offline for now ("disconnected") still gets the messages queued:
	// the outbox sends them once it reconnects. A logged-out or banned number gets nothing.
	if !set.Enabled || (linkState != "connected" && linkState != "disconnected") {
		return nil
	}
	if storeName == "" {
		if err := tx.QueryRow(ctx, `SELECT name FROM tenants WHERE id = $1`, tid).Scan(&storeName); err != nil {
			return err
		}
	}

	// The discount line for the second message, only while the chosen code can still be used.
	couponCode, couponLine := "", ""
	if set.SendCoupon && set.CouponID != "" {
		var d discounts.Discount
		var startsAt, endsAt *string
		err := tx.QueryRow(ctx, `SELECT code, type, value, max_uses, used, active, starts_at::text, ends_at::text
			FROM discounts WHERE tenant_id = $1 AND id::text = $2`, tid, set.CouponID).
			Scan(&d.Code, &d.Type, &d.Value, &d.MaxUses, &d.Used, &d.Active, &startsAt, &endsAt)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if startsAt != nil {
			d.StartsAt = *startsAt
		}
		if endsAt != nil {
			d.EndsAt = *endsAt
		}
		if err == nil && discounts.StateOf(d, now.In(s.loc).Format("2006-01-02")) == "active" {
			couponCode = d.Code
			couponLine = fmt.Sprintf("\nاستخدم كود الخصم %s لتحصل على خصم %s.", d.Code, discountValue(d))
		}
	}

	send := func(which string, msg RecoveryMessage, def string, extra string) error {
		sentCol := which + "_sent_at"
		cond := sentCol + " IS NULL"
		if which == "second" {
			cond += " AND first_sent_at IS NOT NULL"
		}
		rows, err := tx.Query(ctx, `SELECT id, customer_name, phone FROM abandoned_carts
			WHERE tenant_id = $1 AND status = 'abandoned' AND cart_id IS NOT NULL AND `+cond+`
			  AND last_activity <= $2 AND last_activity > $3
			ORDER BY last_activity FOR UPDATE SKIP LOCKED`,
			tid, now.Add(-time.Duration(msg.DelayMinutes)*time.Minute), now.Add(-SendWindow))
		if err != nil {
			return err
		}
		type due struct {
			id          uuid.UUID
			name, phone string
		}
		var list []due
		for rows.Next() {
			var d due
			if err := rows.Scan(&d.id, &d.name, &d.phone); err != nil {
				rows.Close()
				return err
			}
			list = append(list, d)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		tpl := strings.TrimSpace(msg.Text)
		if tpl == "" {
			tpl = def
		}
		for _, d := range list {
			text := strings.NewReplacer("{name}", d.name, "{store}", storeName, "{link}", storeLink, "{coupon}", couponCode).Replace(tpl) + extra
			if _, err := tx.Exec(ctx, `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text) VALUES ($1, 'cart_recovery', $2, $3)`,
				tid, orders.IntlPhone(d.phone), text); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `UPDATE abandoned_carts SET `+sentCol+` = $3, coupon_code = CASE WHEN $4 = '' THEN coupon_code ELSE $4 END
				WHERE tenant_id = $1 AND id = $2`, tid, d.id, now, extraCode(which, couponCode)); err != nil {
				return err
			}
		}
		return nil
	}
	if err := send("first", set.First, DefaultFirstRecovery, ""); err != nil {
		return err
	}
	return send("second", set.Second, DefaultSecondRecovery, couponLine)
}

// extraCode is the code recorded on the cart: only the second message carries one.
func extraCode(which, code string) string {
	if which == "second" {
		return code
	}
	return ""
}

// discountValue is the discount as the customer reads it: "10%" or "50 ج.م".
func discountValue(d discounts.Discount) string {
	if d.Type == "percent" {
		return strconv.FormatFloat(d.Value.EGP(), 'f', -1, 64) + "%"
	}
	return d.Value.Format()
}
