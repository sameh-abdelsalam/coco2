package ads

import (
	"context"
	"errors"
	"math"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/platform/egypt"
	"coco/services/api/internal/platform/money"
)

// CampaignSpend is one campaign's ad spend in a period.
type CampaignSpend struct {
	Platform, Campaign string
	ID                 string // Meta's campaign id; empty for spend typed by hand
	Amount             money.Piasters
	// Read from Meta (ad_spend_daily), with its impressions and clicks.
	FromMeta            bool
	Impressions, Clicks int64
	// NeedsRate: the ad account is not in EGP and no exchange rate is set, so Amount is zero.
	NeedsRate bool
}

// SpendBetween is the store's ad spend in [start, end), the one count behind the campaigns table and
// the profit report: what Meta says per day for a linked ad account, and the typed monthly spend, by
// the share of each month's days in the period, for the rest. partial: a typed month counted in part.
func SpendBetween(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end, now time.Time) (out []CampaignSpend, partial bool, err error) {
	first, last := start.In(egypt.Cairo), end.Add(-time.Second).In(egypt.Cairo)
	if out, err = metaSpend(ctx, tx, tid, first, last); err != nil {
		return nil, false, err
	}
	official := len(out) > 0
	rows, err := tx.Query(ctx, `SELECT platform, campaign, month, SUM(amount)::bigint FROM ad_spend
		WHERE tenant_id = $1 AND month >= $2 AND month <= $3 GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`, tid, first.Format("2006-01"), last.Format("2006-01"))
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	for rows.Next() {
		c, month := CampaignSpend{}, ""
		if err := rows.Scan(&c.Platform, &c.Campaign, &month, &c.Amount); err != nil {
			return nil, false, err
		}
		if c.Platform == "meta" && official {
			continue // Meta's own figures replace the typed Meta spend
		}
		days, of := monthShare(month, start, end, now)
		c.Amount = money.Piasters(int64(c.Amount) * int64(days) / int64(of))
		partial = partial || days < of
		out = append(out, c)
	}
	return out, partial, rows.Err()
}

// monthShare is how many of a month's days ("2006-01", Cairo) fall in [start, end), and how many days
// its spend covers: the whole month, or up to today in the current one (the merchant types what was
// spent so far).
func monthShare(month string, start, end, now time.Time) (days, of int) {
	m, err := time.ParseInLocation("2006-01", month, egypt.Cairo)
	if err != nil {
		return 0, 1
	}
	next := m.AddDate(0, 1, 0)
	today := now.In(egypt.Cairo)
	if tomorrow := time.Date(today.Year(), today.Month(), today.Day()+1, 0, 0, 0, 0, egypt.Cairo); tomorrow.After(m) && tomorrow.Before(next) {
		next = tomorrow
	}
	count := func(from, to time.Time) int { return int(to.Sub(from).Hours()/24 + 0.5) } // a clock change moves an hour
	from, to := m, next
	if start.After(from) {
		from = start
	}
	if end.Before(to) {
		to = end
	}
	of = count(m, next)
	if !to.After(from) {
		return 0, of
	}
	return min(count(from, to), of), of
}

// metaSpend sums the spend read from Meta over [from, to] per campaign, in piasters: an EGP account
// as it is, another currency through the merchant's rate (none set: NeedsRate, spend left out).
func metaSpend(ctx context.Context, tx pgx.Tx, tid uuid.UUID, from, to time.Time) ([]CampaignSpend, error) {
	var rate float64
	err := tx.QueryRow(ctx, `SELECT fx_rate::float8 FROM meta_ad_links WHERE tenant_id = $1`, tid).Scan(&rate)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	rows, err := tx.Query(ctx, `SELECT campaign_id, MAX(campaign_name), SUM(spend_minor)::bigint, MAX(currency),
			SUM(impressions)::bigint, SUM(clicks)::bigint
		FROM ad_spend_daily WHERE tenant_id = $3 AND day >= $1::date AND day <= $2::date GROUP BY campaign_id`, from.Format("2006-01-02"), to.Format("2006-01-02"), tid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []CampaignSpend
	for rows.Next() {
		c := CampaignSpend{Platform: "meta", FromMeta: true}
		var minor int64
		var currency string
		if err := rows.Scan(&c.ID, &c.Campaign, &minor, &currency, &c.Impressions, &c.Clicks); err != nil {
			return nil, err
		}
		switch {
		case currency == "EGP":
			c.Amount = money.Piasters(minor)
		case rate > 0:
			c.Amount = money.Piasters(math.Round(float64(minor) * rate))
		default:
			c.NeedsRate = true
		}
		out = append(out, c)
	}
	return out, rows.Err()
}
