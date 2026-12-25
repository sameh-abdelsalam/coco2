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
const RatingSQL = `LEFT JOIN LATERAL customer_rating(c.tenant_id, c.phone_digits, c.blocked) r ON true`

// RatingColumns are the rating columns read by scanRating, in order.
const RatingColumns = `COALESCE(r.delivered, 0), COALESCE(r.refused, 0), COALESCE(r.returned, 0), COALESCE(r.refused_30d, 0), r.rate, COALESCE(r.return_rate, 0), COALESCE(r.tier, 'new')`

// RatingOf rates a phone number: the saved customer with this main number (blocked by hand or not),
// or only the orders for a number no customer has yet.
func RatingOf(ctx context.Context, tx pgx.Tx, tid uuid.UUID, phone string) (Rating, error) {
	var r Rating
	digits := NormalizePhone(phone)
	// Blocked by either number: ordering from the extra number must not slip past the block
	// (the order flags already match both numbers).
	err := tx.QueryRow(ctx, `SELECT `+RatingColumns+` FROM customer_rating($1, $2,
		COALESCE((SELECT bool_or(blocked) FROM customers WHERE tenant_id = $1
			AND (phone_digits = $2 OR alt_phone_digits = $2)), false)) r`,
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

// Platform tiers (owner, 2026-12-09), as platform_rating returns them (migration 0089).
const (
	PlatformNew     = "new"
	PlatformTrusted = "trusted"
	PlatformGood    = "good"
	PlatformWatch   = "watch"
	PlatformRisky   = "risky"
)

// PlatformRating is how a phone number did with every store on the platform: counts and a tier
// only, never which stores. Refusals the stores marked as the courier's mistake are left out.
type PlatformRating struct {
	Delivered    int    `json:"delivered"`
	Refused      int    `json:"refused"`
	Rate         *int   `json:"rate"` // nil when no shipped order
	Stores       int    `json:"stores"`
	Cancelled30d int    `json:"cancelled30d"`
	Tier         string `json:"tier"`
}

// PlatformRatingOf rates a phone number over all the stores (platform_rating).
func PlatformRatingOf(ctx context.Context, tx pgx.Tx, phone string) (PlatformRating, error) {
	var r PlatformRating
	err := tx.QueryRow(ctx, `SELECT delivered, refused, rate, stores, cancelled_30d, tier FROM platform_rating($1)`, phone).
		Scan(&r.Delivered, &r.Refused, &r.Rate, &r.Stores, &r.Cancelled30d, &r.Tier)
	return r, err
}

// PlatformRatingsOf rates many phone numbers in one query (the paged customers list), keyed by the
// phone string passed in, so the list does not run one query per row.
func PlatformRatingsOf(ctx context.Context, tx pgx.Tx, phones []string) (map[string]PlatformRating, error) {
	out := make(map[string]PlatformRating, len(phones))
	if len(phones) == 0 {
		return out, nil
	}
	rows, err := tx.Query(ctx, `SELECT p.phone, r.delivered, r.refused, r.rate, r.stores, r.cancelled_30d, r.tier
		FROM unnest($1::text[]) AS p(phone), LATERAL platform_rating(p.phone) AS r`, phones)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var ph string
		var r PlatformRating
		if err := rows.Scan(&ph, &r.Delivered, &r.Refused, &r.Rate, &r.Stores, &r.Cancelled30d, &r.Tier); err != nil {
			return nil, err
		}
		out[ph] = r
	}
	return out, rows.Err()
}

// What a store does with a number the platform rates risky (customers page, tab «الإعدادات»,
// orderFlow.platformRisky): only show it (default), treat it as «خطر جدًا» in this store
// (a call and a deposit before shipping), or block it.
const (
	PlatformRiskyWarn     = "warn"
	PlatformRiskyCritical = "critical"
	PlatformRiskyBlock    = "block"
)

// Rated is a number's tier in this store after the store's platform rule, with both ratings.
type Rated struct {
	Store    Rating
	Platform PlatformRating
	Tier     string // the tier the order engine and the checkout act on
}

// RateWithPlatform rates a phone in the store and on the platform, and applies the store's rule
// for numbers the platform rates risky. A store's own block always wins.
func RateWithPlatform(ctx context.Context, tx pgx.Tx, tid uuid.UUID, phone string) (Rated, error) {
	st, err := RatingOf(ctx, tx, tid, phone)
	if err != nil {
		return Rated{}, err
	}
	pl, err := PlatformRatingOf(ctx, tx, phone)
	if err != nil {
		return Rated{}, err
	}
	out := Rated{Store: st, Platform: pl, Tier: st.Tier}
	if pl.Tier != PlatformRisky || st.Tier == TierBlocked {
		return out, nil
	}
	var rule string
	if err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT order_flow->>'platformRisky' FROM store_settings WHERE tenant_id = $1), '')`, tid).Scan(&rule); err != nil {
		return Rated{}, err
	}
	switch rule {
	case PlatformRiskyBlock:
		out.Tier = TierBlocked
	case PlatformRiskyCritical:
		out.Tier = TierCritical
	}
	return out, nil
}

// PlatformTierLabels are the platform tier names shown to the merchant (customer-tier.ts has the same).
var PlatformTierLabels = map[string]string{
	PlatformNew: "جديد على المنصة", PlatformTrusted: "موثوق على المنصة", PlatformGood: "جيد على المنصة",
	PlatformWatch: "تحت المراقبة على المنصة", PlatformRisky: "خطر على المنصة",
}
