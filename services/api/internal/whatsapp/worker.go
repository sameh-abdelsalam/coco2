package whatsapp

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/orders"
)

// The coco-worker side of WhatsApp: hand queued messages to CoCo Done within the number's daily
// limit, and read CoCo Done's events (link state, customer replies, delivery results).

// Stream is the Redis stream CoCo Done publishes to.
const Stream = "coco:whatsapp:events"

const group = "coco-worker"

// Sender hands a message to CoCo Done (Client implements it).
type Sender interface {
	SendMessage(ctx context.Context, tenant, phone, text, ref string, poll json.RawMessage) error
}

// Official sends one outbox message through the store's official WhatsApp number (metachannels).
type Official interface {
	// data is the template's values written when the message was queued (empty: text only). It
	// answers Meta's id of the message, which Meta's later "failed" webhook names.
	SendOutbox(ctx context.Context, tid uuid.UUID, kind, orderID, phone, text string, data []byte) (string, error)
}

// Worker delivers the outbox and applies CoCo Done's events.
type Worker struct {
	// official sends for stores that confirm through the official connect; nil: CoCo Done only.
	official Official
	// parked: CoCo Done is off (config COCO_DONE); only the official path sends.
	parked bool
	pool   *pgxpool.Pool
	rdb    *redis.Client
	sender Sender
	orders *orders.Store
	log    *slog.Logger
	now    func() time.Time
	// claimIdle: how long an event stays unacknowledged before this worker claims it back and
	// tries again. Tests shrink it to recover an event in milliseconds.
	claimIdle time.Duration
	// relistCursor is the last store relist checked (Deliver runs on one goroutine).
	relistCursor uuid.UUID
}

// NewWorker returns the WhatsApp worker.
func NewWorker(pool *pgxpool.Pool, rdb *redis.Client, sender Sender, ordersStore *orders.Store, log *slog.Logger) *Worker {
	return &Worker{pool: pool, rdb: rdb, sender: sender, orders: ordersStore, log: log, now: time.Now, claimIdle: time.Minute}
}

// WithOfficial lets stores that chose the official connect send through it.
func (w *Worker) WithOfficial(o Official) *Worker {
	w.official = o
	return w
}

// Park stops handing messages to CoCo Done; messages of a store without an official number fail
// with the reason (failUnsendable).
func (w *Worker) Park() *Worker {
	w.parked = true
	return w
}

// officialBatch: messages one pass sends for a store through the official connect. Meta paces its
// own tiers, so CoCo Done's warm-up limits do not apply.
const officialBatch = 50

// officialTries is how many times a message is tried before it fails (waits 2, 4, 8, 16, 32 minutes).
const officialTries = 6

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
	if days < 0 { // connected_since ahead of now (a clock moved): the first day, not less
		days = 0
	}
	return 20 + (200-20)*days/7
}

// HourlyLimit applies to every number.
const HourlyLimit = 30

// Deliver sends each store's queued messages, oldest first: through its official number, or handed
// to CoCo Done within the limits (messages over the limit wait and go out later). Only stores with
// messages waiting are read (wa_outbox_due, kept by a trigger), so a pass costs nothing for the
// stores with nothing to send, however many there are.
func (w *Worker) Deliver(ctx context.Context) error {
	if err := w.relist(ctx); err != nil {
		return err
	}
	return w.DeliverDue(ctx)
}

// DeliverDue is Deliver without looking for stores the due list missed: the pass a new message asks
// for (events.WakeWADeliver).
func (w *Worker) DeliverDue(ctx context.Context) error {
	rows, err := w.pool.Query(ctx, `SELECT w.tenant_id FROM wa_outbox_due w JOIN tenants t ON t.id = w.tenant_id WHERE `+db.StoreOpen+` ORDER BY w.since LIMIT 5000`)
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
	if err := rows.Err(); err != nil {
		return err
	}
	for _, tid := range tenants {
		if err := w.deliverStore(ctx, tid); err != nil {
			w.log.Error("whatsapp delivery failed", "tenant", tid, "error", err)
			continue
		}
		if err := w.clearDue(ctx, tid); err != nil {
			w.log.Error("whatsapp due list", "tenant", tid, "error", err)
		}
	}
	return nil
}

// relistSlice is how many stores each pass re-checks for a waiting message, so every store is checked
// once in a while (a few minutes per 100,000 stores) and a mark the lock-free trigger missed
// (migration 0082) is caught without one long scan.
const relistSlice = 2000

// relist puts on the due list the stores of the next slice that have a message queued or handed.
func (w *Worker) relist(ctx context.Context) error {
	rows, err := w.pool.Query(ctx, `SELECT id FROM tenants WHERE id > $1 ORDER BY id LIMIT $2`, w.relistCursor, relistSlice)
	if err != nil {
		return err
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return err
	}
	w.relistCursor = uuid.Nil
	if len(ids) == relistSlice {
		w.relistCursor = ids[len(ids)-1]
	}
	for _, tid := range ids {
		if err := db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `INSERT INTO wa_outbox_due (tenant_id) SELECT $1::uuid
				WHERE EXISTS (SELECT 1 FROM whatsapp_outbox WHERE tenant_id = $1 AND status IN ('queued', 'handed')) ON CONFLICT DO NOTHING`, tid)
			return err
		}); err != nil {
			return err
		}
	}
	return nil
}

// logChanged refreshes the open message log (area wa-log) after a pass that touched n messages. A
// store whose messages only wait announces nothing: it did every 15 s, and each time its open pages
// and its storefront's kept catalog (events.StoreVersion) were read again.
func logChanged(tid uuid.UUID, n int) {
	if n > 0 {
		events.Publish(tid, "wa-log.changed", nil)
	}
}

// clearDue takes the store off the due list when nothing waits any more; one still waiting goes to
// the end of the list, so a large store never holds the others back. The row is removed before the
// check, so a message queued meanwhile puts it back through the trigger; a mark missed in a rare race is caught by relist's slices.
func (w *Worker) clearDue(ctx context.Context, tid uuid.UUID) error {
	return db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM wa_outbox_due WHERE tenant_id = $1`, tid); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO wa_outbox_due (tenant_id) SELECT $1::uuid
			WHERE EXISTS (SELECT 1 FROM whatsapp_outbox WHERE tenant_id = $1 AND status IN ('queued', 'handed')) ON CONFLICT DO NOTHING`, tid)
		return err
	})
}

type queued struct {
	id, phone, text string
	poll            json.RawMessage // empty when the message has no poll
}

// HandedTimeout (6 hours, longer than any queue CoCo Done keeps) is how long a message handed to CoCo Done may wait for its sent or failed result;
// after it, it is marked failed so the merchant sees it and can send again (audit A48: it used to
// stay «waiting» for ever when the result never came).
const HandedTimeout = 6 * time.Hour

// failUnsendable fails, with the reason on the order, the messages of a store that has no
// official number while CoCo Done is parked: they could never be sent, and the store leaves the
// due list instead of being read on every pass.
func (w *Worker) failUnsendable(ctx context.Context, tid uuid.UUID) error {
	var ids []string
	err := db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id::text FROM whatsapp_outbox WHERE tenant_id = $1 AND status IN ('queued', 'handed') LIMIT $2`, tid, officialBatch)
		if err != nil {
			return err
		}
		ids, err = pgx.CollectRows(rows, pgx.RowTo[string])
		return err
	})
	if err != nil {
		return err
	}
	defer logChanged(tid, len(ids))
	for _, id := range ids {
		if err := w.Apply(ctx, Event{Type: "failed", Tenant: tid.String(), Ref: id, Error: "رقم واتساب للتأكيد غير مربوط، اربطه من صفحة تأكيد الطلبات التلقائي"}); err != nil {
			return err
		}
	}
	return nil
}

// deliverStore claims the messages that fit the limits in a short transaction, then sends them with
// no transaction or lock open (audit A48: up to 30 calls of 10 s each used to run inside one).
func (w *Worker) deliverStore(ctx context.Context, tid uuid.UUID) error {
	now := w.now()
	if w.official != nil {
		official, err := w.deliverOfficial(ctx, tid, now)
		if err != nil || official {
			return err
		}
	}
	if w.parked {
		return w.failUnsendable(ctx, tid)
	}
	var batch []queued
	var lost []string // confirmations whose result never came
	err := db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
		// The store sets how long a result may take (Settings > order confirmation); 6 hours when not set.
		timeout := HandedTimeout
		var hours *float64
		if err := tx.QueryRow(ctx, `SELECT (confirmation->>'sendResultHours')::numeric FROM store_settings WHERE tenant_id = $1`, tid).Scan(&hours); err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if hours != nil && *hours > 0 {
			// Capped: an absurd setting overflowed the duration negative and failed every
			// handed message at once. A week is past any result wait.
			timeout = time.Duration(min(*hours, 24*7) * float64(time.Hour))
		}
		rows, err := tx.Query(ctx, `UPDATE whatsapp_outbox SET status = 'failed', error = 'لم تصل نتيجة الإرسال من خدمة واتساب', done_at = $2
			WHERE tenant_id = $1 AND status = 'handed' AND handed_at < $3
			RETURNING CASE WHEN kind = 'confirmation' THEN COALESCE(order_id::text, '') ELSE '' END`, tid, now, now.Add(-timeout))
		if err != nil {
			return err
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		for _, id := range ids {
			if id != "" {
				lost = append(lost, id)
			}
		}
		var state, age string
		var since *time.Time
		err = tx.QueryRow(ctx, `SELECT l.state, l.connected_since, COALESCE(s.confirmation->>'numberAge', '')
			FROM whatsapp_links l LEFT JOIN store_settings s ON s.tenant_id = l.tenant_id WHERE l.tenant_id = $1`, tid).Scan(&state, &since, &age)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil // not linked: messages wait
			}
			return err
		}
		if state != "connected" {
			return nil
		}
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
		// Claimed as handed now, so the limits count them and no other worker takes them.
		rows, err = tx.Query(ctx, `UPDATE whatsapp_outbox SET status = 'handed', handed_at = $3, attempts = attempts + 1
			WHERE id IN (SELECT id FROM whatsapp_outbox WHERE tenant_id = $1 AND status = 'queued' ORDER BY created_at LIMIT $2 FOR UPDATE SKIP LOCKED)
			RETURNING id::text, phone, text, poll, created_at`, tid, room, now)
		if err != nil {
			return err
		}
		type row struct {
			q  queued
			at time.Time
		}
		var claimed []row
		for rows.Next() {
			var r row
			if err := rows.Scan(&r.q.id, &r.q.phone, &r.q.text, &r.q.poll, &r.at); err != nil {
				rows.Close()
				return err
			}
			claimed = append(claimed, r)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		sort.Slice(claimed, func(i, j int) bool { return claimed[i].at.Before(claimed[j].at) })
		for _, r := range claimed {
			batch = append(batch, r.q)
		}
		return nil
	})
	if err != nil {
		return err
	}
	defer logChanged(tid, len(lost)+len(batch))
	for _, orderID := range lost {
		if err := w.orders.MarkSendFailed(ctx, tid, orderID, "confirmation", "لم تصل نتيجة الإرسال من خدمة واتساب", ""); err != nil {
			w.log.Error("whatsapp lost result", "tenant", tid, "error", err)
		}
	}
	for i, q := range batch {
		// CoCo Done queues and paces the sending itself; the outbox id comes back on the result event.
		if err := w.sender.SendMessage(ctx, tid.String(), q.phone, q.text, q.id, q.poll); err != nil {
			// CoCo Done unreachable (or the worker is shutting down): this message and the rest go
			// back to the queue for the next tick. The requeue must run on the context that cannot
			// be canceled: a shutdown may be the very thing that failed the send, and a requeue lost
			// to it would leave the batch handed for ever, later marked failed with its
			// confirmation orders.
			w.log.Error("whatsapp send failed; the batch returns to the queue", "tenant", tid, "error", err)
			rest := make([]string, 0, len(batch)-i)
			for _, r := range batch[i:] {
				rest = append(rest, r.id)
			}
			sendErr := err
			nc := context.WithoutCancel(ctx)
			return db.WithTenantTx(nc, w.pool, tid, func(tx pgx.Tx) error {
				_, err := tx.Exec(nc, `UPDATE whatsapp_outbox SET status = 'queued', handed_at = NULL, error = $3
					WHERE tenant_id = $1 AND status = 'handed' AND id = ANY(coco_uuids($2))`, tid, rest, sendErr.Error())
				return err
			})
		}
	}
	return nil
}

// Event is one message of CoCo Done's stream (services/coco-done/events.go).
type Event struct {
	Type   string `json:"type"` // connected, disconnected, logged_out, banned, qr_success, message, sent, failed, restarted
	Tenant string `json:"tenant"`
	Phone  string `json:"phone"`
	Text   string `json:"text"`
	Ref    string `json:"ref"`
	Error  string `json:"error"`
	Fix    string `json:"fix,omitempty"` // official sends only: what the merchant does (orders.sendFixes)
	At     string `json:"at"`            // when CoCo Done published it (RFC 3339)
}

// maxEventTries: after this many failed deliveries an event is dropped with a log, so an event
// that can never be applied (for example one for a store deleted between CoCo Done publishing it
// and the worker reading it) cannot loop for ever.
const maxEventTries = 10

// ReadEvents reads the stream in a consumer group until ctx ends, so each event is handled once
// even with several workers. An event is acknowledged only after it was applied; one that failed
// to apply, or that a worker read and then died before acknowledging it, is claimed back after
// claimIdle and tried again (XReadGroup with ">" never shows it again).
func (w *Worker) ReadEvents(ctx context.Context, consumer string) {
	if err := w.rdb.XGroupCreateMkStream(ctx, Stream, group, "0").Err(); err != nil && !strings.Contains(err.Error(), "BUSYGROUP") {
		w.log.Error("whatsapp stream group", "error", err)
	}
	for ctx.Err() == nil {
		w.claimPending(ctx, consumer)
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
				w.handle(ctx, m)
			}
		}
	}
}

// handle applies one stream event and acknowledges it only when it was applied (an unreadable
// event is dropped, as before); a failed apply leaves it pending for the next claim pass.
func (w *Worker) handle(ctx context.Context, m redis.XMessage) {
	data, _ := m.Values["data"].(string)
	var e Event
	if err := json.Unmarshal([]byte(data), &e); err == nil {
		if err := w.Apply(ctx, e); err != nil {
			w.log.Error("whatsapp event", "type", e.Type, "error", err)
			return // not acknowledged: claimPending tries it again
		}
	}
	w.rdb.XAck(ctx, Stream, group, m.ID)
}

// claimPending re-delivers the events some worker read but never acknowledged: an apply that
// failed on a database hiccup, or a worker that died between the read and the ack. Without this
// pass such an event was lost for ever, and a store that missed its "connected" event never
// delivered a message again.
func (w *Worker) claimPending(ctx context.Context, consumer string) {
	pending, err := w.rdb.XPendingExt(ctx, &redis.XPendingExtArgs{Stream: Stream, Group: group, Idle: w.claimIdle, Start: "-", End: "+", Count: 50}).Result()
	if err != nil {
		if !errors.Is(err, redis.Nil) && ctx.Err() == nil {
			w.log.Error("whatsapp stream pending", "error", err)
		}
		return
	}
	for _, p := range pending {
		if p.RetryCount >= maxEventTries {
			w.log.Error("whatsapp event dropped after repeated failures", "id", p.ID, "tries", p.RetryCount)
			w.rdb.XAck(ctx, Stream, group, p.ID)
			continue
		}
		msgs, err := w.rdb.XClaim(ctx, &redis.XClaimArgs{Stream: Stream, Group: group, Consumer: consumer, MinIdle: w.claimIdle, Messages: []string{p.ID}}).Result()
		if err != nil {
			if !errors.Is(err, redis.Nil) && ctx.Err() == nil {
				w.log.Error("whatsapp stream claim", "error", err)
			}
			continue
		}
		for _, m := range msgs {
			w.handle(ctx, m)
		}
	}
}

// Apply handles one CoCo Done event.
func (w *Worker) Apply(ctx context.Context, e Event) error {
	tid, err := uuid.Parse(e.Tenant)
	if err != nil {
		return nil // not a store id: ignore
	}
	switch e.Type {
	case "restarted":
		// CoCo Done lost its in-memory queue: what it was handed before it started goes back to
		// the queue. Only before that moment, so a message handed to the new process is not sent twice.
		at, err := time.Parse(time.RFC3339Nano, e.At)
		if err != nil {
			return nil
		}
		return db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `UPDATE whatsapp_outbox SET status = 'queued', handed_at = NULL
				WHERE tenant_id = $1 AND status = 'handed' AND handed_at < $2`, tid, at)
			return err
		})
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
			return w.orders.CustomerWrote(ctx, tid, e.Phone, e.Text)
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
			// The first final result wins: a late or repeated event (a replayed stream, a result
			// after the handed timeout) must not flip a sent message to failed on the order.
			return tx.QueryRow(ctx, `UPDATE whatsapp_outbox SET status = $3, error = $4, done_at = NOW() WHERE tenant_id = $1 AND id = coco_uuid($2)
				AND status IN ('queued', 'handed')
				RETURNING COALESCE(order_id::text, ''), kind`, tid, e.Ref, status, e.Error).Scan(&orderID, &kind)
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if e.Type == "failed" && orderID != "" {
			return w.orders.MarkSendFailed(ctx, tid, orderID, kind, e.Error, e.Fix)
		}
		if e.Type == "sent" && kind == "confirmation" && orderID != "" {
			return w.orders.MarkSent(ctx, tid, orderID)
		}
	}
	return nil
}

// deliverOfficial sends the store's queued messages through its official number when the store
// chose it (one way at a time, so CoCo Done is not linked then). It answers false for a store on
// the quick link. A message stays 'handed' until Meta's answer is written, so nothing is lost on a
// restart: a handed message is taken again after a wait that doubles with each try (2, 4 ... 60
// minutes), which also retries Meta's passing errors, and after officialTries it fails with a reason.
func (w *Worker) deliverOfficial(ctx context.Context, tid uuid.UUID, now time.Time) (bool, error) {
	type msg struct {
		id, kind, orderID, phone, text, lastErr string
		data                                    []byte
		tries                                   int
	}
	var batch []msg
	official := false
	err := db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
		var chosen, connected bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM meta_channels WHERE tenant_id = $1 AND confirmations),
			EXISTS (SELECT 1 FROM meta_channels WHERE tenant_id = $1 AND confirmations AND status = 'connected')`, tid).Scan(&chosen, &connected); err != nil {
			return err
		}
		official = chosen
		if !connected {
			// The confirmations number is chosen but disconnected (needs reconnect): messages
			// wait for it instead of failing for ever as "no number linked" — reconnecting a
			// minute later used to find every waiting confirmation already failed.
			return nil
		}
		rows, err := tx.Query(ctx, `UPDATE whatsapp_outbox SET status = 'handed', handed_at = $3, attempts = attempts + 1
			WHERE id IN (SELECT id FROM whatsapp_outbox WHERE tenant_id = $1 AND (status = 'queued'
				OR (status = 'handed' AND handed_at < $3::timestamptz - make_interval(mins => LEAST(power(2, attempts)::int, 60))))
				ORDER BY created_at LIMIT $2 FOR UPDATE SKIP LOCKED)
			RETURNING id::text, kind, COALESCE(order_id::text, ''), phone, text, data, attempts, COALESCE(error, '')`, tid, officialBatch, now)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var m msg
			if err := rows.Scan(&m.id, &m.kind, &m.orderID, &m.phone, &m.text, &m.data, &m.tries, &m.lastErr); err != nil {
				return err
			}
			batch = append(batch, m)
		}
		return rows.Err()
	})
	if err != nil || !official {
		return official, err
	}
	defer logChanged(tid, len(batch))
	for _, m := range batch {
		e := Event{Type: "sent", Tenant: tid.String(), Ref: m.id}
		if m.tries > officialTries {
			// The last passing reason (such as a template still in review) says why, not a guess.
			e.Type, e.Error = "failed", "تعذّر الإرسال بعد عدة محاولات، Meta لا تستقبل الرسائل الآن"
			if m.lastErr != "" {
				e.Error = "تعذّر الإرسال بعد عدة محاولات: " + m.lastErr
			}
		} else if wamid, sendErr := w.official.SendOutbox(ctx, tid, m.kind, m.orderID, m.phone, m.text, m.data); sendErr != nil {
			var t interface{ Temporary() bool }
			if errors.As(sendErr, &t) && t.Temporary() {
				w.log.Warn("whatsapp official send retried later", "tenant", tid, "try", m.tries, "error", sendErr)
				if err := db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
					_, err := tx.Exec(ctx, `UPDATE whatsapp_outbox SET error = $3 WHERE tenant_id = $1 AND id = $2::uuid`, tid, m.id, sendErr.Error())
					return err
				}); err != nil {
					return true, err
				}
				continue // stays handed: taken again after its wait
			}
			e.Type, e.Error = "failed", sendErr.Error()
			var f interface{ Fix() string }
			if errors.As(sendErr, &f) {
				e.Fix = f.Fix()
			}
			w.log.Error("whatsapp official send failed", "tenant", tid, "error", sendErr)
		} else if wamid != "" {
			// Kept so Meta's later "failed" webhook finds this message (metachannels saveStatus).
			// shortcut: a webhook filed before this write finds no row and is dropped; Meta's statuses
			// come after the send's answer and the inbound pass waits half a second, so keep the id from the send's own tx if one is ever lost.
			if err := db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
				_, err := tx.Exec(ctx, `UPDATE whatsapp_outbox SET wamid = $3 WHERE tenant_id = $1 AND id = $2::uuid`, tid, m.id, wamid)
				return err
			}); err != nil {
				return true, err
			}
		}
		// The same result path as CoCo Done's events: the outbox row and the order's mark.
		if err := w.Apply(context.WithoutCancel(ctx), e); err != nil {
			return true, err
		}
	}
	return true, nil
}
