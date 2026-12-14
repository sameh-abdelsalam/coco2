package metachannels

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
)

// Spend from Meta (plan A3): once a day the worker reads each connected ad account's spend per
// campaign and day (Insights API) into ad_spend_daily; the campaign report uses it in place of the
// spend typed by hand. Meta revises recent days, so every pass reads the last 7 again.

// spendBackfill is how far back the first read goes; spendRecent is what later reads cover.
const (
	spendBackfill = 90
	spendRecent   = 7
)

type insightRow struct {
	CampaignID   string `json:"campaign_id"`
	CampaignName string `json:"campaign_name"`
	Spend        string `json:"spend"`
	Impressions  string `json:"impressions"`
	Clicks       string `json:"clicks"`
	Currency     string `json:"account_currency"`
	Day          string `json:"date_start"`
}

// minorUnits turns Meta's decimal spend ("123.45") into hundredths, exactly for two decimals.
func minorUnits(s string) (int64, error) {
	f, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
	if err != nil || f < 0 || math.IsInf(f, 0) || math.IsNaN(f) || f > 1e12 {
		return 0, fmt.Errorf("bad spend %q", s)
	}
	return int64(math.Round(f * 100)), nil
}

// SyncSpend reads the spend of every store with a chosen ad account. It returns how many stores it
// read; one store's failure is logged by the caller and never stops the others.
func (s *Sender) SyncSpend(ctx context.Context, now time.Time) (int, []error) {
	return s.forTenants(ctx, `SELECT tenant_id FROM ads_linked_tenants`, func(ctx context.Context, tid uuid.UUID) (int, error) {
		if err := s.syncStoreSpend(ctx, tid, now); err != nil {
			return 0, err
		}
		return 1, nil
	})
}

func (s *Sender) syncStoreSpend(ctx context.Context, tid uuid.UUID, now time.Time) error {
	var sealed []byte
	var accountID, status string
	var synced *time.Time
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT sealed_token, ad_account_id, status, spend_synced_at FROM meta_ad_links WHERE tenant_id = $1`, tid).
			Scan(&sealed, &accountID, &status, &synced)
	})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (accountID == "" || status != "connected")) {
		return nil
	}
	if err != nil {
		return err
	}
	token, err := s.seal.open(tid, adsSealID, sealed)
	if err != nil {
		return err
	}
	days := spendRecent
	if synced == nil {
		days = spendBackfill
	} else if gap := int(now.Sub(*synced).Hours()/24) + 2; gap > days {
		// The worker (or the link) was down longer than the recent window: read back to the
		// last sync, or those days' spend is missing from the report for ever.
		days = min(gap, spendBackfill)
	}
	until := now.UTC().Format("2006-01-02")
	since := now.UTC().AddDate(0, 0, -days+1).Format("2006-01-02")
	rng, _ := json.Marshal(map[string]string{"since": since, "until": until})
	q := url.Values{
		"access_token": {token}, "level": {"campaign"}, "time_increment": {"1"}, "limit": {"500"},
		"fields": {"campaign_id,campaign_name,spend,impressions,clicks,account_currency"}, "time_range": {string(rng)},
	}
	var all []insightRow
	truncated := false
	path := "/" + url.PathEscape(accountID) + "/insights"
	for page := 0; page < 50; page++ { // 50 pages of 500 rows is far past 90 days of campaigns
		var res struct {
			Data   []insightRow `json:"data"`
			Paging struct {
				Cursors struct {
					After string `json:"after"`
				} `json:"cursors"`
				Next string `json:"next"`
			} `json:"paging"`
		}
		if err := graph(ctx, http.MethodGet, path, q, nil, &res); err != nil {
			if tokenRevoked(err) {
				adsReconnect(ctx, s.pool, tid)
			}
			return err
		}
		all = append(all, res.Data...)
		if res.Paging.Next == "" || res.Paging.Cursors.After == "" {
			break
		}
		if page == 49 {
			truncated = true
		}
		q.Set("after", res.Paging.Cursors.After)
	}
	if truncated {
		// Half a window must not replace the whole one: the delete below would erase spend
		// Meta still reports on the pages not read.
		return fmt.Errorf("insights for %s: more than 50 pages", accountID)
	}
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		// The account may have been switched while Meta was read: the old account's spend must
		// not land on the new link (chooseAds cleared it for the new account to start again).
		var current string
		if err := tx.QueryRow(ctx, `SELECT ad_account_id FROM meta_ad_links WHERE tenant_id = $1`, tid).Scan(&current); err != nil {
			return err
		}
		if current != accountID {
			return nil
		}
		// The window is replaced whole, so a campaign Meta no longer reports for a day goes away.
		if _, err := tx.Exec(ctx, `DELETE FROM ad_spend_daily WHERE tenant_id = $3 AND day >= $1::date AND day <= $2::date`, since, until, tid); err != nil {
			return err
		}
		for _, r := range all {
			minor, err := minorUnits(r.Spend)
			if err != nil || r.CampaignID == "" || r.Day == "" {
				continue // a row Meta sent malformed is skipped, the rest of the day still counts
			}
			imp, _ := strconv.ParseInt(r.Impressions, 10, 64)
			clk, _ := strconv.ParseInt(r.Clicks, 10, 64)
			if _, err := tx.Exec(ctx, `INSERT INTO ad_spend_daily (tenant_id, day, campaign_id, campaign_name, spend_minor, currency, impressions, clicks)
				VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8)
				ON CONFLICT (tenant_id, day, campaign_id) DO UPDATE SET campaign_name = EXCLUDED.campaign_name,
					spend_minor = EXCLUDED.spend_minor, currency = EXCLUDED.currency, impressions = EXCLUDED.impressions, clicks = EXCLUDED.clicks`,
				tid, r.Day, r.CampaignID, r.CampaignName, minor, r.Currency, imp, clk); err != nil {
				return err
			}
		}
		_, err := tx.Exec(ctx, `UPDATE meta_ad_links SET spend_synced_at = NOW() WHERE tenant_id = $1`, tid)
		if err != nil {
			return err
		}
		// The ads pages show the new spend at once.
		return events.Notify(ctx, tx, tid, "ads.changed", nil)
	})
}
