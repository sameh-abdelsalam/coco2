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

	"koko/services/api/internal/catalog"
	"koko/services/api/internal/customers"
	"koko/services/api/internal/db"
	"koko/services/api/internal/discounts"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/money"
)

// Abandoned carts and their WhatsApp recovery messages (plan PLAN_carts_ads_2026-11-28, C1).
//
// koko-worker calls SweepCarts once a minute. For every store it:
//  1. registers store carts that have a phone and no order and stayed idle for the merchant's
//     wait (RecoverySettings.AbandonAfterMinutes) as abandoned carts, with their value, step,
//     source and score, and keeps them up to date while the customer comes back;
//  2. marks a cart recovered when it became an order: "recovered_whatsapp" after a message,
//     otherwise "recovered_self", with the order's total;
//  3. when the messages are on and WhatsApp is linked, queues each due message (up to three) with
//     a link that reopens the same cart, respecting quiet hours, the weekly limit per phone and
//     the minimum delivery rate. Carts idle for longer than SendWindow get nothing.

// SendWindow is the oldest last activity a recovery message is still sent for.
const SendWindow = 3 * 24 * time.Hour

// lowStockMax: a product with this many pieces left or fewer gets the "only N left" line.
const lowStockMax = 3

const (
	DefaultFirstRecovery  = "مرحبًا {name}، لاحظنا أنك تركت منتجات في سلتك في {store}. أكمل طلبك من هنا: {link}"
	DefaultSecondRecovery = "مرحبًا {name}، ما زالت منتجاتك محجوزة لك في {store}. أكمل طلبك الآن: {link}"
)

// sentColumns are the abandoned_carts columns that record each message.
var sentColumns = []string{"first_sent_at", "second_sent_at", "third_sent_at"}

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

func (s *Service) sweepTenant(ctx context.Context, tid uuid.UUID, storeLink string, now time.Time) error {
	products, categories, err := s.catalogData(ctx, tid)
	if err != nil {
		return err
	}
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		set, err := recoverySettings(ctx, tx, tid)
		if err != nil {
			return err
		}
		if err := registerAbandoned(ctx, tx, tid, now, set, products, categories); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE abandoned_carts a
				SET status = CASE WHEN a.messages_sent > 0 OR a.first_sent_at IS NOT NULL THEN 'recovered_whatsapp' ELSE 'recovered_self' END,
				    order_number = c.order_number, recovered_at = $2,
				    recovered_total = COALESCE((SELECT o.total_piasters FROM orders o WHERE o.tenant_id = $1 AND o.id = c.order_id), 0)
			FROM storefront_carts c
			WHERE a.tenant_id = $1 AND c.tenant_id = $1 AND a.cart_id = c.id AND a.status = 'abandoned' AND c.order_id IS NOT NULL`, tid, now); err != nil {
			return err
		}
		return s.sendRecovery(ctx, tx, tid, storeLink, now, set, products, categories)
	})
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
	var delivered, refused int
	err = tx.QueryRow(ctx, `SELECT delivered_orders, refused_orders FROM customers WHERE tenant_id = $1 AND phone = $2`, tid, phone).Scan(&delivered, &refused)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && delivered+refused == 0) {
		return 70, false, nil
	}
	if err != nil {
		return 0, false, err
	}
	return delivered * 100 / (delivered + refused), true, nil
}

// registerAbandoned adds the idle carts with a phone and refreshes those the customer came back to.
func registerAbandoned(ctx context.Context, tx pgx.Tx, tid uuid.UUID, now time.Time, set RecoverySettings, products []catalog.Product, categories []catalog.Category) error {
	rows, err := tx.Query(ctx, `SELECT c.id, c.customer_name, c.customer_phone, c.items, c.updated_at, c.step, c.attribution, c.governorate
		FROM storefront_carts c
		LEFT JOIN abandoned_carts a ON a.tenant_id = c.tenant_id AND a.cart_id = c.id
		WHERE c.tenant_id = $1 AND c.order_id IS NULL AND c.customer_phone <> '' AND jsonb_array_length(c.items) > 0
		  AND c.updated_at <= $2 AND (a.id IS NULL OR (a.status = 'abandoned' AND c.updated_at > a.last_activity))`,
		tid, now.Add(-time.Duration(set.AbandonAfterMinutes)*time.Minute))
	if err != nil {
		return err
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
			return err
		}
		list = append(list, f)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, f := range list {
		var items []CartItem
		if err := json.Unmarshal(f.items, &items); err != nil {
			return err
		}
		_, view, _ := resolve(items, products, categories)
		out := make([]abandonedItem, 0, len(view))
		var value money.Piasters
		for _, l := range view {
			out = append(out, abandonedItem{Name: l.Name, Variant: l.VariantName, Quantity: l.Quantity, UnitPrice: l.UnitPrice.EGP()})
			value += l.LineTotal
		}
		itemsJSON, err := json.Marshal(out)
		if err != nil {
			return err
		}
		phone := customers.NormalizePhone(f.phone)
		rate, _, err := deliveryRate(ctx, tx, tid, phone)
		if err != nil {
			return err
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
			return err
		}
	}
	return nil
}

// attributionPlatform is the ad platform a saved visit source points to ("" when none).
func attributionPlatform(raw []byte) string {
	var a Attribution
	if len(raw) == 0 || json.Unmarshal(raw, &a) != nil {
		return ""
	}
	return a.Platform()
}

// activeCoupon returns the code and the discount line for a message, only while the code can still
// be used today.
func (s *Service) activeCoupon(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string, now time.Time) (string, string, error) {
	if id == "" {
		return "", "", nil
	}
	var d discounts.Discount
	var startsAt, endsAt *string
	err := tx.QueryRow(ctx, `SELECT code, type, value, max_uses, used, active, starts_at::text, ends_at::text
		FROM discounts WHERE tenant_id = $1 AND id::text = $2`, tid, id).
		Scan(&d.Code, &d.Type, &d.Value, &d.MaxUses, &d.Used, &d.Active, &startsAt, &endsAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", nil
	}
	if err != nil {
		return "", "", err
	}
	if startsAt != nil {
		d.StartsAt = *startsAt
	}
	if endsAt != nil {
		d.EndsAt = *endsAt
	}
	if discounts.StateOf(d, now.In(s.loc).Format("2006-01-02")) != "active" {
		return "", "", nil
	}
	return d.Code, fmt.Sprintf("\nاستخدم كود الخصم %s لتحصل على خصم %s.", d.Code, discountValue(d)), nil
}

// lowStockLine is "only N left of X" for the first product in the cart that is really running out.
func lowStockLine(raw []byte, products []catalog.Product, categories []catalog.Category) string {
	var items []CartItem
	if json.Unmarshal(raw, &items) != nil {
		return ""
	}
	lines, _, _ := resolve(items, products, categories)
	for _, l := range lines {
		if l.Variant.Stock > 0 && l.Variant.Stock <= lowStockMax {
			return fmt.Sprintf("\nتنبيه: باقي %d قطع فقط من %s.", l.Variant.Stock, l.Product.Name)
		}
	}
	return ""
}

// sendRecovery queues every due message when the messages are on and WhatsApp is linked.
func (s *Service) sendRecovery(ctx context.Context, tx pgx.Tx, tid uuid.UUID, storeLink string, now time.Time,
	set RecoverySettings, products []catalog.Product, categories []catalog.Category) error {
	var storeName, linkState string
	err := tx.QueryRow(ctx, `SELECT COALESCE(s.store->>'name', ''), COALESCE(l.state, '')
		FROM store_settings s LEFT JOIN whatsapp_links l ON l.tenant_id = s.tenant_id WHERE s.tenant_id = $1`, tid).Scan(&storeName, &linkState)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	// A linked number that is only offline for now ("disconnected") still gets the messages queued:
	// the outbox sends them once it reconnects. A logged-out or banned number gets nothing.
	if !set.Enabled || (linkState != "connected" && linkState != "disconnected") {
		return nil
	}
	// Quiet hours: nothing goes out now; the due messages go when they end.
	if set.QuietHours.quiet(now.In(s.loc).Hour()) {
		return nil
	}
	if storeName == "" {
		if err := tx.QueryRow(ctx, `SELECT name FROM tenants WHERE id = $1`, tid).Scan(&storeName); err != nil {
			return err
		}
	}

	prevCol := ""
	for i, msg := range set.Messages {
		if i >= len(sentColumns) {
			break
		}
		if !msg.Enabled {
			continue
		}
		col := sentColumns[i]
		cond := col + " IS NULL"
		if prevCol != "" {
			cond += " AND " + prevCol + " IS NOT NULL"
		}
		prevCol = col
		rows, err := tx.Query(ctx, `SELECT a.id, a.customer_name, a.phone, c.recovery_token, c.items
			FROM abandoned_carts a JOIN storefront_carts c ON c.tenant_id = a.tenant_id AND c.id = a.cart_id
			WHERE a.tenant_id = $1 AND a.status = 'abandoned' AND `+cond+`
			  AND a.last_activity <= $2 AND a.last_activity > $3
			ORDER BY a.last_activity FOR UPDATE OF a SKIP LOCKED`,
			tid, now.Add(-time.Duration(msg.DelayMinutes)*time.Minute), now.Add(-SendWindow))
		if err != nil {
			return err
		}
		type due struct {
			id                 uuid.UUID
			name, phone, token string
			items              []byte
		}
		var list []due
		for rows.Next() {
			var d due
			if err := rows.Scan(&d.id, &d.name, &d.phone, &d.token, &d.items); err != nil {
				rows.Close()
				return err
			}
			list = append(list, d)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		if len(list) == 0 {
			continue
		}
		code, couponLine, err := s.activeCoupon(ctx, tx, tid, msg.CouponID, now)
		if err != nil {
			return err
		}
		tpl := strings.TrimSpace(msg.Text)
		if tpl == "" {
			tpl = defaultRecoveryTexts[i]
		}
		for _, d := range list {
			ok, err := s.maySend(ctx, tx, tid, set, d.phone, now)
			if err != nil {
				return err
			}
			if !ok {
				continue
			}
			link := storeLink + "?cart=" + d.token
			text := strings.NewReplacer("{name}", d.name, "{store}", storeName, "{link}", link, "{coupon}", code).Replace(tpl)
			if !strings.Contains(tpl, "{coupon}") {
				text += couponLine
			}
			if set.LowStockLine {
				text += lowStockLine(d.items, products, categories)
			}
			if _, err := tx.Exec(ctx, `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text) VALUES ($1, 'cart_recovery', $2, $3)`,
				tid, orders.IntlPhone(d.phone), text); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `UPDATE abandoned_carts SET `+col+` = $3, messages_sent = messages_sent + 1,
					coupon_code = CASE WHEN $4 = '' THEN coupon_code ELSE $4 END
				WHERE tenant_id = $1 AND id = $2`, tid, d.id, now, code); err != nil {
				return err
			}
		}
	}
	return nil
}

// maySend applies the weekly limit per phone and the minimum delivery rate.
func (s *Service) maySend(ctx context.Context, tx pgx.Tx, tid uuid.UUID, set RecoverySettings, phone string, now time.Time) (bool, error) {
	if set.WeeklyLimit > 0 {
		var sent int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM whatsapp_outbox WHERE tenant_id = $1 AND kind = 'cart_recovery' AND phone = $2 AND created_at > $3`,
			tid, orders.IntlPhone(phone), now.Add(-7*24*time.Hour)).Scan(&sent); err != nil {
			return false, err
		}
		if sent >= set.WeeklyLimit {
			return false, nil
		}
	}
	if set.SkipLowRate {
		rate, known, err := deliveryRate(ctx, tx, tid, phone)
		if err != nil {
			return false, err
		}
		if known && rate < set.MinDeliveryRate {
			return false, nil
		}
	}
	return true, nil
}

// discountValue is the discount as the customer reads it: "10%" or "50 ج.م".
func discountValue(d discounts.Discount) string {
	if d.Type == "percent" {
		return strconv.FormatFloat(d.Value.EGP(), 'f', -1, 64) + "%"
	}
	return d.Value.Format()
}
