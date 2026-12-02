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
	"koko/services/api/internal/discounts"
	"koko/services/api/internal/orders"
)

// Sending the recovery messages (step 3 of SweepCarts in recovery.go): the due messages, their
// discount line, the low-stock line, quiet hours, the weekly limit and the delivery-rate rule.

// activeCoupon returns the code and the discount line for a message, only while the code can still
// be used today.
func (s *Service) activeCoupon(ctx context.Context, tx pgx.Tx, tid uuid.UUID, id string, now time.Time) (string, string, error) {
	if id == "" {
		return "", "", nil
	}
	var d discounts.Discount
	var startsAt, endsAt *string
	err := tx.QueryRow(ctx, `SELECT code, type, value, max_uses, used, active, starts_at::text, ends_at::text
		FROM discounts WHERE tenant_id = $1 AND id = koko_uuid($2)`, tid, id).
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
		// Due carts: idle past this message's delay, and within SendWindow — a cart idle exactly
		// SendWindow is still due (the longest delay Validate allows is SendWindow itself), one
		// idle longer gets nothing.
		rows, err := tx.Query(ctx, `SELECT a.id, a.customer_name, a.phone, c.recovery_token, c.items
			FROM abandoned_carts a JOIN storefront_carts c ON c.tenant_id = a.tenant_id AND c.id = a.cart_id
			WHERE a.tenant_id = $1 AND a.status = 'abandoned' AND `+cond+`
			  AND a.last_activity <= $2 AND a.last_activity >= $3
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
		// The text promises a discount code ({coupon}); with no code that can be used today the
		// promise would reach the customer empty (the appended line is simply left out, but a
		// placeholder in the merchant's own sentence cannot be), so this message waits — its
		// column stays empty — until a code works again.
		if code == "" && strings.Contains(tpl, "{coupon}") {
			continue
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
