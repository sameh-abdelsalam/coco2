package storefront

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/events"
	"coco/services/api/internal/msglinks"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
)

// Sending the recovery messages (step 3 of SweepCarts in recovery.go): the due messages as the
// fixed cart templates (cart_reminder_1..3) with the cart's products, the discount code and its
// value, a «كمّل طلبك» button behind a message link, quiet hours, the weekly limit, the
// delivery-rate rule and the minimum cart value. Inside the customer's 24 hours the sender sends them as free text.

// cartTemplate picks the message: with a code that works today the code copy (the last message of
// three says it is the last), otherwise the plain reminder.
func cartTemplate(i int, withCode bool) string {
	switch {
	case !withCode:
		return "cart_reminder_1"
	case i == MaxRecoveryMessages-1:
		return "cart_reminder_3"
	}
	return "cart_reminder_2"
}

// cartItems names the cart's products, as the order messages do.
func cartItems(raw []byte, products []catalog.Product, categories []catalog.Category) []string {
	var items []CartItem
	if json.Unmarshal(raw, &items) != nil {
		return nil
	}
	_, view, _ := resolve(items, products, categories)
	out := make([]string, 0, len(view))
	for _, l := range view {
		out = append(out, orders.ItemText(l.Name, l.VariantName, l.Quantity))
	}
	return out
}

// sendRecovery queues every due message when the messages are on and the store sends WhatsApp.
func (s *Service) sendRecovery(ctx context.Context, tx pgx.Tx, tid uuid.UUID, now time.Time,
	set RecoverySettings, cat *catalogSnapshot) error {
	var storeName string
	var ready bool
	var waJSON []byte
	// The official number for confirmations sends them; the quick link (CoCo Done, parked) too
	// while it is linked or only offline for now.
	err := tx.QueryRow(ctx, `SELECT COALESCE(NULLIF(s.store->>'name', ''), t.name), COALESCE(s.wa_messages, '{}'::jsonb),
			EXISTS (SELECT 1 FROM meta_channels m WHERE m.tenant_id = $1 AND m.confirmations AND m.status = 'connected')
			OR EXISTS (SELECT 1 FROM whatsapp_links l WHERE l.tenant_id = $1 AND l.state IN ('connected', 'disconnected'))
		FROM tenants t LEFT JOIN store_settings s ON s.tenant_id = t.id WHERE t.id = $1`, tid).Scan(&storeName, &waJSON, &ready)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if !set.Enabled || !ready {
		return nil
	}
	// Quiet hours (the store's one value, shared with the confirm reminders): nothing goes out now;
	// the due messages go when they end.
	var wa orders.WAMessages
	if err := json.Unmarshal(waJSON, &wa); err != nil {
		return err
	}
	if wa.QuietOrDefault().Quiet(now.In(s.loc).Hour()) {
		return nil
	}

	prevCol, prevDelay := "", time.Duration(0)
	for i, msg := range set.Messages {
		if i >= len(sentColumns) {
			break
		}
		if !msg.Enabled {
			continue
		}
		col := sentColumns[i]
		cond := col + " IS NULL"
		delay := time.Duration(msg.DelayMinutes) * time.Minute
		if prevCol != "" {
			// An hour apart at least (or the merchant's own shorter gap): after the quiet hours both may be due.
			gap := min(delay-prevDelay, time.Hour)
			cond += fmt.Sprintf(" AND %s <= $2::timestamptz + INTERVAL '%d seconds'", prevCol, int((delay - gap).Seconds()))
		}
		prevCol, prevDelay = col, delay
		// Due carts: idle past this message's delay, still unordered and untouched since they
		// were registered (a customer who came back or just ordered gets no reminder), and within SendWindow.
		rows, err := tx.Query(ctx, `SELECT a.id, a.customer_name, a.phone, c.recovery_token, c.items
			FROM abandoned_carts a JOIN storefront_carts c ON c.tenant_id = a.tenant_id AND c.id = a.cart_id
			WHERE a.tenant_id = $1 AND a.status = 'abandoned' AND c.order_id IS NULL AND c.updated_at = a.last_activity AND `+cond+`
			  AND a.last_activity <= $2 AND a.last_activity >= $3 AND a.value >= $4
			ORDER BY a.last_activity FOR UPDATE OF a SKIP LOCKED`,
			tid, now.Add(-delay), now.Add(-max(SendWindow, delay+24*time.Hour)), int64(money.FromEGP(float64(set.MinCartValue))))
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
		// A code that cannot be used today (stopped, ended, used up) is left out: the plain reminder goes.
		code, value, withCode, err := discounts.ActiveCoupon(ctx, tx, tid, msg.CouponID, now.In(s.loc).Format("2006-01-02"))
		if err != nil {
			return err
		}
		key := cartTemplate(i, withCode)
		for _, d := range list {
			ok, err := s.maySend(ctx, tx, tid, set, d.phone, now)
			if err != nil {
				return err
			}
			if !ok {
				continue // limits
			}
			if cat == nil {
				return errNeedCatalog
			}
			items := cartItems(d.items, cat.products, cat.categories)
			if len(items) == 0 {
				continue // nothing left in the cart to show (products removed)
			}
			values := map[string]string{"name": orders.FirstName(d.name), "store": storeName}
			if withCode {
				values["code"], values["discount"] = code, value
			}
			if err := orders.QueueTemplate(ctx, tx, tid, "", "cart_recovery", orders.IntlPhone(d.phone), key,
				items, values, msglinks.Cart, d.token); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `UPDATE abandoned_carts SET `+col+` = $3, messages_sent = messages_sent + 1,
					coupon_code = CASE WHEN $4 = '' THEN coupon_code ELSE $4 END
				WHERE tenant_id = $1 AND id = $2`, tid, d.id, now, code); err != nil {
				return err
			}
			if err := events.Notify(ctx, tx, tid, "carts.changed", map[string]string{"id": d.id.String()}); err != nil {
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
