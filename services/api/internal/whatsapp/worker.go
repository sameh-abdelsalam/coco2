package whatsapp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"koko/services/api/internal/db"
	"koko/services/api/internal/orders"
)

// The koko-worker side of WhatsApp: hand queued messages to Koko Done within the number's daily
// limit, and read Koko Done's events (link state, customer replies, delivery results).

// Stream is the Redis stream Koko Done publishes to.
const Stream = "koko:whatsapp:events"

const group = "koko-worker"

// Sender hands a message to Koko Done (Client implements it).
type Sender interface {
	SendMessage(ctx context.Context, tenant, phone, text, ref string, poll json.RawMessage) error
}

// Worker delivers the outbox and applies Koko Done's events.
type Worker struct {
	pool   *pgxpool.Pool
	rdb    *redis.Client
	sender Sender
	orders *orders.Store
	log    *slog.Logger
	now    func() time.Time
}

// NewWorker returns the WhatsApp worker.
func NewWorker(pool *pgxpool.Pool, rdb *redis.Client, sender Sender, ordersStore *orders.Store, log *slog.Logger) *Worker {
	return &Worker{pool: pool, rdb: rdb, sender: sender, orders: ordersStore, log: log, now: time.Now}
}

// DailyLimit is how many messages a number may send today: an old number up to 200 a day, a new one
// warms up from 20 a day to 200 over its first week (Settings > order confirmation). Every number
// also sends at most 30 an hour.
func DailyLimit(numberAge string, connectedSince, now time.Time) int {
	if numberAge != "new" || connectedSince.IsZero() {
		return 200
	}
	days := int(now.Sub(connectedSince).Hours() / 24)
	if days >= 7 {
		return 200
	}
	return 20 + (200-20)*days/7
}

// HourlyLimit applies to every number.
const HourlyLimit = 30

// Deliver hands each store's queued messages to Koko Done, oldest first, within the limits.
// Messages over the limit wait and go out later.
func (w *Worker) Deliver(ctx context.Context) error {
	rows, err := w.pool.Query(ctx, `SELECT id FROM tenants`)
	if err != nil {
		return err
	}
	var tenants []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		tenants = append(tenants, id)
	}
	rows.Close()
	for _, tid := range tenants {
		if err := w.deliverStore(ctx, tid); err != nil {
			w.log.Error("whatsapp delivery failed", "tenant", tid, "error", err)
		}
	}
	return nil
}

type queued struct {
	id, phone, text string
	poll            json.RawMessage // empty when the message has no poll
}

func (w *Worker) deliverStore(ctx context.Context, tid uuid.UUID) error {
	return db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
		var state, age string
		var since *time.Time
		err := tx.QueryRow(ctx, `SELECT l.state, l.connected_since, COALESCE(s.confirmation->>'numberAge', '')
			FROM whatsapp_links l LEFT JOIN store_settings s ON s.tenant_id = l.tenant_id WHERE l.tenant_id = $1`, tid).Scan(&state, &since, &age)
		if errors.Is(err, pgx.ErrNoRows) || state != "connected" {
			return nil // not linked: messages wait
		}
		if err != nil {
			return err
		}
		now := w.now()
		var lastDay, lastHour int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FILTER (WHERE handed_at > $2), COUNT(*) FILTER (WHERE handed_at > $3)
			FROM whatsapp_outbox WHERE tenant_id = $1 AND handed_at IS NOT NULL`, tid, now.Add(-24*time.Hour), now.Add(-time.Hour)).Scan(&lastDay, &lastHour); err != nil {
			return err
		}
		connected := time.Time{}
		if since != nil {
			connected = *since
		}
		room := min(DailyLimit(age, connected, now)-lastDay, HourlyLimit-lastHour)
		if room <= 0 {
			return nil
		}
		rows, err := tx.Query(ctx, `SELECT id::text, phone, text, poll FROM whatsapp_outbox WHERE tenant_id = $1 AND status = 'queued'
			ORDER BY created_at LIMIT $2 FOR UPDATE SKIP LOCKED`, tid, room)
		if err != nil {
			return err
		}
		var batch []queued
		for rows.Next() {
			var q queued
			if err := rows.Scan(&q.id, &q.phone, &q.text, &q.poll); err != nil {
				rows.Close()
				return err
			}
			batch = append(batch, q)
		}
		rows.Close()
		for _, q := range batch {
			// Koko Done queues and paces the sending itself; the outbox id comes back on the result event.
			if err := w.sender.SendMessage(ctx, tid.String(), q.phone, q.text, q.id, q.poll); err != nil {
				_, _ = tx.Exec(ctx, `UPDATE whatsapp_outbox SET attempts = attempts + 1, error = $3 WHERE tenant_id = $1 AND id = koko_uuid($2)`, tid, q.id, err.Error())
				return nil // Koko Done unreachable: try again next tick
			}
			if _, err := tx.Exec(ctx, `UPDATE whatsapp_outbox SET status = 'handed', handed_at = $3, attempts = attempts + 1
				WHERE tenant_id = $1 AND id = koko_uuid($2)`, tid, q.id, now); err != nil {
				return err
			}
		}
		return nil
	})
}

// Event is one message of Koko Done's stream (services/koko-done/events.go).
type Event struct {
	Type   string `json:"type"` // connected, disconnected, logged_out, banned, qr_success, message, sent, failed
	Tenant string `json:"tenant"`
	Phone  string `json:"phone"`
	Text   string `json:"text"`
	Ref    string `json:"ref"`
	Error  string `json:"error"`
}

// ReadEvents reads the stream in a consumer group until ctx ends, so each event is handled once
// even with several workers. An event is acknowledged only after it was applied.
func (w *Worker) ReadEvents(ctx context.Context, consumer string) {
	if err := w.rdb.XGroupCreateMkStream(ctx, Stream, group, "0").Err(); err != nil && !strings.Contains(err.Error(), "BUSYGROUP") {
		w.log.Error("whatsapp stream group", "error", err)
	}
	for ctx.Err() == nil {
		res, err := w.rdb.XReadGroup(ctx, &redis.XReadGroupArgs{Group: group, Consumer: consumer,
			Streams: []string{Stream, ">"}, Count: 50, Block: 5 * time.Second}).Result()
		if err != nil {
			if !errors.Is(err, redis.Nil) && ctx.Err() == nil {
				w.log.Error("whatsapp stream read", "error", err)
				time.Sleep(time.Second)
			}
			continue
		}
		for _, s := range res {
			for _, m := range s.Messages {
				data, _ := m.Values["data"].(string)
				var e Event
				if err := json.Unmarshal([]byte(data), &e); err == nil {
					if err := w.Apply(ctx, e); err != nil {
						w.log.Error("whatsapp event", "type", e.Type, "error", err)
						continue // not acknowledged: it is read again
					}
				}
				w.rdb.XAck(ctx, Stream, group, m.ID)
			}
		}
	}
}

// Apply handles one Koko Done event.
func (w *Worker) Apply(ctx context.Context, e Event) error {
	tid, err := uuid.Parse(e.Tenant)
	if err != nil {
		return nil // not a store id: ignore
	}
	switch e.Type {
	case "connected", "disconnected", "logged_out", "banned":
		return db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `INSERT INTO whatsapp_links (tenant_id, state, detail, connected_since, updated_at)
				VALUES ($1, $2, $3, CASE WHEN $2 = 'connected' THEN NOW() END, NOW())
				ON CONFLICT (tenant_id) DO UPDATE SET state = EXCLUDED.state, detail = EXCLUDED.detail, updated_at = NOW(),
				connected_since = COALESCE(whatsapp_links.connected_since, EXCLUDED.connected_since)`, tid, e.Type, e.Error)
			return err
		})
	case "message":
		reply, ok := orders.ParseReply(e.Text)
		if !ok {
			return nil
		}
		applied, err := w.orders.CustomerReply(ctx, tid, e.Phone, reply, "")
		if err == nil && !applied {
			// No new order of this customer waits for an answer (already answered, cancelled or deleted).
			w.log.Info("whatsapp reply matched no waiting order", "tenant", tid, "reply", string(reply))
		}
		return err
	case "sent", "failed":
		status := e.Type
		var orderID, kind string
		err := db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `UPDATE whatsapp_outbox SET status = $3, error = $4, done_at = NOW() WHERE tenant_id = $1 AND id = koko_uuid($2)
				RETURNING COALESCE(order_id::text, ''), kind`, tid, e.Ref, status, e.Error).Scan(&orderID, &kind)
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if e.Type == "failed" && kind == "confirmation" && orderID != "" {
			return w.orders.MarkSendFailed(ctx, tid, orderID, fmt.Sprint(e.Error))
		}
		if e.Type == "sent" && kind == "confirmation" && orderID != "" {
			return w.orders.MarkSent(ctx, tid, orderID)
		}
	}
	return nil
}
