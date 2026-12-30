package metachannels

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// WhatsApp order events (plan P4b): an order from a customer whose chat was opened by a
// click-to-WhatsApp ad is reported to Meta as a Purchase on the WhatsApp account's dataset
// (Conversions API for business messaging), so the ad's results count orders, not only chats.
// Uses CoCo's system token, which manages every connected WhatsApp account.

// waEventWindow: an order counts for the ad click this long after the click (Meta's 7-day window).
const waEventWindow = 7 * 24 * time.Hour

type waOrder struct {
	orderID       uuid.UUID
	total         int64
	createdAt     time.Time
	clid          string
	channelID     uuid.UUID
	waba, dataset string
}

// SyncWhatsAppOrders reports new orders of ad-opened WhatsApp chats, store by store.
func (s *Sender) SyncWhatsAppOrders(ctx context.Context) (int, []error) {
	if s.systemToken == "" {
		return 0, nil
	}
	// Windows that ended leave the list first, so it stays as small as the live ad chats.
	if _, err := s.pool.Exec(ctx, `DELETE FROM wa_click_tenants WHERE until < NOW()`); err != nil {
		return 0, []error{err}
	}
	return s.forTenants(ctx, `SELECT tenant_id FROM wa_click_tenants`, s.syncStoreWAOrders)
}

func (s *Sender) syncStoreWAOrders(ctx context.Context, tid uuid.UUID) (int, error) {
	var due []waOrder
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		// Phones compared on their last 10 digits: WhatsApp gives 2010..., orders keep 010....
		rows, err := tx.Query(ctx, `SELECT DISTINCT ON (o.id) o.id, o.total_piasters, o.created_at, c.ctwa_clid, ch.id, ch.waba_id, ch.dataset_id
			FROM conversations c
			JOIN meta_channels ch ON ch.id = c.channel_id AND ch.tenant_id = $1 AND ch.kind = 'whatsapp' AND ch.waba_id <> '' AND ch.status = 'connected'
			JOIN orders o ON o.tenant_id = $1 AND NOT o.uncounted AND o.customer_phone_digits <> ''
				AND right(o.customer_phone_digits, 10) = right(regexp_replace(c.contact_phone, '[^0-9]', '', 'g'), 10)
				AND o.created_at >= c.ctwa_at AND o.created_at < c.ctwa_at + $2::interval
			WHERE c.tenant_id = $1 AND c.ctwa_clid <> '' AND c.ctwa_at > NOW() - $2::interval - INTERVAL '1 day'
				AND NOT EXISTS (SELECT 1 FROM meta_wa_order_events e WHERE e.tenant_id = $1 AND e.order_id = o.id)
			ORDER BY o.id, c.ctwa_at DESC LIMIT 200`, tid, waEventWindow.String())
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var o waOrder
			if err := rows.Scan(&o.orderID, &o.total, &o.createdAt, &o.clid, &o.channelID, &o.waba, &o.dataset); err != nil {
				return err
			}
			due = append(due, o)
		}
		return rows.Err()
	})
	if err != nil {
		return 0, err
	}
	q := url.Values{"access_token": {s.systemToken}}
	datasets := map[uuid.UUID]string{}
	noDataset := map[uuid.UUID]bool{} // refused in this pass: asked again in the next, not for every order
	n := 0
	var errs []error
	for _, o := range due {
		if o.dataset == "" {
			o.dataset = datasets[o.channelID]
		}
		if noDataset[o.channelID] {
			continue
		}
		if o.dataset == "" {
			// One dataset per WhatsApp account; Meta answers the existing one when it is there.
			var res struct {
				ID string `json:"id"`
			}
			if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(o.waba)+"/dataset", q, nil, &res); err != nil || res.ID == "" {
				noDataset[o.channelID] = true
				errs = append(errs, fmt.Errorf("dataset %s: %w", o.waba, errors.Join(err, errors.New("no dataset id"))))
				continue // tried again on the next pass
			}
			o.dataset, datasets[o.channelID] = res.ID, res.ID
			if err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
				_, err := tx.Exec(ctx, `UPDATE meta_channels SET dataset_id = $2 WHERE tenant_id = $1 AND id = $3`, tid, res.ID, o.channelID)
				return err
			}); err != nil {
				errs = append(errs, err)
			}
		}
		sendErr := graph(ctx, http.MethodPost, "/"+url.PathEscape(o.dataset)+"/events", q, map[string]any{"data": []any{map[string]any{
			"event_name": "Purchase", "event_time": o.createdAt.Unix(), "event_id": "order-" + o.orderID.String(),
			"action_source": "business_messaging", "messaging_channel": "whatsapp",
			"user_data":   map[string]any{"whatsapp_business_account_id": o.waba, "ctwa_clid": o.clid},
			"custom_data": map[string]any{"currency": "EGP", "value": float64(o.total) / 100},
		}}}, nil)
		if sendErr != nil {
			// Not recorded: the next pass tries again while the click window lasts, instead of
			// one passing Meta error losing the purchase for ever. The event_id is stable, so
			// a send Meta took but answered badly is still counted once.
			errs = append(errs, fmt.Errorf("order %s: %w", o.orderID, sendErr))
			continue
		}
		n++
		if err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `INSERT INTO meta_wa_order_events (tenant_id, order_id, error) VALUES ($1, $2, '') ON CONFLICT DO NOTHING`, tid, o.orderID)
			return err
		}); err != nil {
			errs = append(errs, err)
		}
	}
	return n, errors.Join(errs...)
}
