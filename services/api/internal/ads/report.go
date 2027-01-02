package ads

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/money"
)

// Store reads and writes the ad tables for the dashboard.
type Store struct{ pool *pgxpool.Pool }

func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// Campaign is one row of the performance table: a platform and campaign over a period. Delivered
// orders are the real result for cash on delivery, the same set as Sources (the order reached the
// customer and kept at least part of its value; a full return is not a result); cost per delivered
// order and return on spend are computed from the merchant's spend.
type Campaign struct {
	Platform         string         `json:"platform"`
	Campaign         string         `json:"campaign"`
	Orders           int            `json:"orders"`
	Confirmed        int            `json:"confirmed"`
	Delivered        int            `json:"delivered"`
	Refused          int            `json:"refused"`
	Cancelled        int            `json:"cancelled"`
	Revenue          money.Piasters `json:"revenue"`          // every order
	DeliveredRevenue money.Piasters `json:"deliveredRevenue"` // delivered orders only
	Spend            money.Piasters `json:"spend"`
	CostPerDelivered money.Piasters `json:"costPerDelivered"`
	ReturnOnSpend    float64        `json:"returnOnSpend"` // delivered revenue / spend
	AbandonedCarts   int            `json:"abandonedCarts"`
	// Meta campaigns of a store with the official ads connect: spend, impressions and clicks read
	// from Meta (ad_spend_daily) in place of the spend typed by hand.
	SpendFromMeta bool  `json:"spendFromMeta,omitempty"`
	Impressions   int64 `json:"impressions,omitempty"`
	Clicks        int64 `json:"clicks,omitempty"`
	// NeedsRate: the ad account is not in EGP and no exchange rate is set, so spend is not counted.
	NeedsRate bool `json:"needsRate,omitempty"`
}

// Performance groups the store's orders of a period by platform and campaign, with the
// period's spend (SpendBetween) and the abandoned carts from the same campaigns.
func (s *Store) Performance(ctx context.Context, tid uuid.UUID, from, to time.Time) ([]Campaign, error) {
	out := []Campaign{}
	end := to.AddDate(0, 0, 1)
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT COALESCE(NULLIF(source, ''), 'direct'), COALESCE(NULLIF(attribution->>'campaign', ''), ''),
				COUNT(*),
			COUNT(*) FILTER (WHERE delivery_status IN ('confirmed','processing','shipped','delivered','partial_return','full_return','exchanged')),
			COUNT(*) FILTER (WHERE delivery_status IN ('delivered','partial_return','exchanged')),
			COUNT(*) FILTER (WHERE delivery_status = 'delivery_refused'),
			COUNT(*) FILTER (WHERE delivery_status = 'cancelled_before_ship'),
			COALESCE(SUM(total_piasters), 0)::bigint,
			COALESCE(SUM(total_piasters) FILTER (WHERE delivery_status IN ('delivered','partial_return','exchanged')), 0)::bigint
			FROM orders WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND NOT uncounted
			GROUP BY 1, 2 ORDER BY 3 DESC`, tid, from, end)
		if err != nil {
			return err
		}
		index := map[string]int{}
		for rows.Next() {
			var c Campaign
			if err := rows.Scan(&c.Platform, &c.Campaign, &c.Orders, &c.Confirmed, &c.Delivered, &c.Refused, &c.Cancelled, &c.Revenue, &c.DeliveredRevenue); err != nil {
				rows.Close()
				return err
			}
			index[c.Platform+"\x00"+c.Campaign] = len(out)
			out = append(out, c)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		row := func(platform, campaign string) *Campaign {
			k := platform + "\x00" + campaign
			if i, ok := index[k]; ok {
				return &out[i]
			}
			index[k] = len(out)
			out = append(out, Campaign{Platform: platform, Campaign: campaign})
			return &out[len(out)-1]
		}
		spends, _, err := SpendBetween(ctx, tx, tid, from, end, time.Now())
		if err != nil {
			return err
		}
		for _, x := range spends {
			key := x.Campaign
			if x.ID != "" {
				// The order's utm_campaign may hold the campaign name or its id ({{campaign.name}} / {{campaign.id}}).
				if _, ok := index["meta\x00"+key]; !ok {
					if _, ok := index["meta\x00"+x.ID]; ok {
						key = x.ID
					}
				}
			}
			c := row(x.Platform, key)
			c.Spend += x.Amount
			c.Impressions += x.Impressions
			c.Clicks += x.Clicks
			c.SpendFromMeta = c.SpendFromMeta || x.FromMeta
			c.NeedsRate = c.NeedsRate || x.NeedsRate
		}
		carts, err := tx.Query(ctx, `SELECT COALESCE(NULLIF(source, ''), 'direct'), COALESCE(attribution->>'campaign', ''), COUNT(*)
			FROM abandoned_carts WHERE tenant_id = $1 AND created_at >= $2 AND created_at < $3 AND status = 'abandoned' GROUP BY 1, 2`, tid, from, end)
		if err != nil {
			return err
		}
		defer carts.Close()
		for carts.Next() {
			var p, c string
			var n int
			if err := carts.Scan(&p, &c, &n); err != nil {
				return err
			}
			// A campaign with carts but no orders yet still shows: its carts are the report's
			// earliest sign the campaign is bringing people who do not buy.
			row(p, c).AbandonedCarts = n
		}
		return carts.Err()
	})
	for i := range out {
		c := &out[i]
		if c.Spend > 0 {
			if c.Delivered > 0 {
				c.CostPerDelivered = c.Spend / money.Piasters(c.Delivered)
			}
			c.ReturnOnSpend = float64(c.DeliveredRevenue) / float64(c.Spend)
		}
	}
	return out, err
}

// Spend is the merchant's spend for a month, platform and campaign (empty campaign = the platform's total).
type Spend struct {
	Month    string         `json:"month"`
	Platform string         `json:"platform"`
	Campaign string         `json:"campaign"`
	Amount   money.Piasters `json:"amount"`
}

// SaveSpend sets one spend (0 removes it).
func (s *Store) SaveSpend(ctx context.Context, tid uuid.UUID, sp Spend) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if sp.Amount <= 0 {
			_, err := tx.Exec(ctx, `DELETE FROM ad_spend WHERE tenant_id = $1 AND month = $2 AND platform = $3 AND campaign = $4`, tid, sp.Month, sp.Platform, sp.Campaign)
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO ad_spend (tenant_id, month, platform, campaign, amount) VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (tenant_id, month, platform, campaign) DO UPDATE SET amount = EXCLUDED.amount`, tid, sp.Month, sp.Platform, sp.Campaign, sp.Amount)
		return err
	})
}

// ListSpend returns the spend of a month.
func (s *Store) ListSpend(ctx context.Context, tid uuid.UUID, month string) ([]Spend, error) {
	out := []Spend{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT month, platform, campaign, amount FROM ad_spend WHERE tenant_id = $1 AND month = $2 ORDER BY platform, campaign`, tid, month)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var x Spend
			if err := rows.Scan(&x.Month, &x.Platform, &x.Campaign, &x.Amount); err != nil {
				return err
			}
			out = append(out, x)
		}
		return rows.Err()
	})
	return out, err
}

// LogEntry is one sent event as the dashboard's "recent events" shows it.
type LogEntry struct {
	ID          string     `json:"id"`
	Platform    string     `json:"platform"`
	Event       string     `json:"event"`
	OrderNumber string     `json:"orderNumber,omitempty"`
	At          time.Time  `json:"at"`
	Status      string     `json:"status"` // pending | sent | failed
	Ok          bool       `json:"ok"`
	Attempts    int        `json:"attempts"`
	Error       string     `json:"error,omitempty"`
	SentAt      *time.Time `json:"sentAt,omitempty"`
	Test        bool       `json:"test"`
}

// Health counts the last day's events per state.
type Health struct {
	Sent    int `json:"sent"`
	Pending int `json:"pending"`
	Failed  int `json:"failed"`
}

// Log returns the latest events (status "" = all) and the last day's health.
func (s *Store) Log(ctx context.Context, tid uuid.UUID, status string, limit int) ([]LogEntry, Health, error) {
	out := []LogEntry{}
	var h Health
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id::text, platform, name, order_number, created_at, status, attempts, error, sent_at, test
			FROM ad_events WHERE tenant_id = $1 AND ($2 = '' OR status = $2) ORDER BY created_at DESC LIMIT $3`, tid, status, limit)
		if err != nil {
			return err
		}
		for rows.Next() {
			var e LogEntry
			var name string
			if err := rows.Scan(&e.ID, &e.Platform, &name, &e.OrderNumber, &e.At, &e.Status, &e.Attempts, &e.Error, &e.SentAt, &e.Test); err != nil {
				rows.Close()
				return err
			}
			e.Event = PlatformName(e.Platform, name)
			e.Ok = e.Status == "sent"
			out = append(out, e)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `SELECT COUNT(*) FILTER (WHERE status = 'sent'), COUNT(*) FILTER (WHERE status = 'pending'), COUNT(*) FILTER (WHERE status = 'failed')
			FROM ad_events WHERE tenant_id = $1 AND created_at > NOW() - INTERVAL '1 day'`, tid).Scan(&h.Sent, &h.Pending, &h.Failed)
	})
	return out, h, err
}

// Retry puts failed events back in the queue (after the merchant fixed a key).
func (s *Store) Retry(ctx context.Context, tid uuid.UUID) (int, error) {
	var n int64
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE ad_events SET status = 'pending', attempts = 0, next_at = NOW(), error = ''
			WHERE tenant_id = $1 AND status = 'failed' AND created_at > NOW() - INTERVAL '7 days'`, tid)
		n = tag.RowsAffected()
		events.Wake(tx, events.WakeAds)
		return err
	})
	return int(n), err
}

// QueueTest queues a test event for one platform (it shows in the platform's test view when the
// merchant saved a test code).
func (s *Store) QueueTest(ctx context.Context, tid uuid.UUID, platform string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		cfg, err := LoadConfig(ctx, tx, tid)
		if err != nil {
			return err
		}
		if !cfg.SendsFromServer(platform) {
			return ErrNotReady
		}
		only := Config{ServerSide: true}
		switch platform {
		case "meta":
			only.Meta = cfg.Meta
		case "tiktok":
			only.TikTok = cfg.TikTok
		case "google":
			only.Google = cfg.Google
		case "snapchat":
			only.Snapchat = cfg.Snapchat
		}
		ev := Event{Name: ViewContent, EventID: "test-" + uuid.NewString(), Time: time.Now(), Value: 1, Currency: "EGP",
			Items: []Item{{ID: "test", Name: "منتج تجريبي", Price: 1, Quantity: 1}}, User: User{ExternalIDHash: Hash("coco-test")}}
		if err := Enqueue(ctx, tx, tid, only, ev); err != nil {
			return err
		}
		events.Wake(tx, events.WakeAds)
		_, err = tx.Exec(ctx, `UPDATE ad_events SET test = true WHERE tenant_id = $1 AND event_id = $2`, tid, ev.EventID)
		return err
	})
}
