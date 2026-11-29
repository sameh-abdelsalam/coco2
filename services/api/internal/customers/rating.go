package customers

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// The customer's delivery rating and tier (owner, 2026-11-29). The rules live in one place, the
// SQL function customer_rating (migration 0034); every screen and step reads it from there: the
// customers list and tabs, the order engine, the store checkout and cart recovery. This file only
// carries the result and its Arabic labels.

// Tiers, as customer_rating returns them.
const (
	TierNew      = "new"
	TierTrusted  = "trusted"
	TierGood     = "good"
	TierRisky    = "risky"
	TierCritical = "critical"
	TierBlocked  = "blocked"
)

// Rating is a customer's record over the counted orders (the last 10 finished orders of the last
// 12 months by default) and the tier it gives.
type Rating struct {
	Delivered  int    `json:"delivered"` // includes returned and exchanged orders (the customer received them)
	Refused    int    `json:"refused"`
	Returned   int    `json:"returned"`
	Refused30d int    `json:"refused30d"`
	Rate       *int   `json:"rate"` // nil for a new customer (never shown as 0% or 100%)
	ReturnRate int    `json:"returnRate"`
	Tier       string `json:"tier"`
}

// TierLabels are the tier names shown to the merchant (the dashboard has the same in customer-tier.ts).
var TierLabels = map[string]string{
	TierNew: "عميل جديد", TierTrusted: "موثوق", TierGood: "جيد", TierRisky: "خطر", TierCritical: "خطر جدًا", TierBlocked: "محظور",
}

// TierActions are what each tier needs before shipping.
var TierActions = map[string]string{
	TierNew:      "تأكيد واتساب إجباري",
	TierTrusted:  "تأكيد تلقائي",
	TierGood:     "تأكيد واتساب",
	TierRisky:    "تأكيد واتساب + مكالمة",
	TierCritical: "مكالمة + عربون قبل الشحن",
	TierBlocked:  "الرقم محظور",
}

// RatingSQL is the LATERAL join that rates a customer row aliased c (columns r.*).
const RatingSQL = `LEFT JOIN LATERAL customer_rating(c.tenant_id, regexp_replace(c.phone, '[^0-9]', '', 'g'), c.blocked) r ON true`

// RatingColumns are the rating columns read by scanRating, in order.
const RatingColumns = `COALESCE(r.delivered, 0), COALESCE(r.refused, 0), COALESCE(r.returned, 0), COALESCE(r.refused_30d, 0), r.rate, COALESCE(r.return_rate, 0), COALESCE(r.tier, 'new')`

// RatingOf rates a phone number: the saved customer with this main number (blocked by hand or not),
// or only the orders for a number no customer has yet.
func RatingOf(ctx context.Context, tx pgx.Tx, tid uuid.UUID, phone string) (Rating, error) {
	var r Rating
	digits := NormalizePhone(phone)
	err := tx.QueryRow(ctx, `SELECT `+RatingColumns+` FROM customer_rating($1, $2,
		COALESCE((SELECT bool_or(blocked) FROM customers WHERE tenant_id = $1 AND regexp_replace(phone, '[^0-9]', '', 'g') = $2), false)) r`,
		tid, digits).Scan(&r.Delivered, &r.Refused, &r.Returned, &r.Refused30d, &r.Rate, &r.ReturnRate, &r.Tier)
	if errors.Is(err, pgx.ErrNoRows) {
		return Rating{Tier: TierNew}, nil
	}
	return r, err
}

// RateOr is the rate in percent, or def for a new customer.
func (r Rating) RateOr(def int) int {
	if r.Rate == nil {
		return def
	}
	return *r.Rate
}
