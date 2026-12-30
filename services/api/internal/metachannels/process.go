package metachannels

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
)

// ProcessBatch is how many webhook bodies one worker pass takes.
const ProcessBatch = 100

// Process moves waiting webhook bodies into each store's conversations. Several workers can run
// it at once (SKIP LOCKED); a retried webhook never doubles a message (unique message id).
// It returns how many bodies it handled. names, when set, fills a new Messenger or Instagram
// contact's name (their webhooks carry only an id).
func Process(ctx context.Context, pool *pgxpool.Pool, names *Sender) (int, error) {
	return process(ctx, pool, names, false)
}

// ProcessNew is Process without the bodies that failed before: a busy hour wakes the worker twice a
// second, and a short failure would use up all their tries (inboundMaxTries) in seconds.
func ProcessNew(ctx context.Context, pool *pgxpool.Pool, names *Sender) (int, error) {
	return process(ctx, pool, names, true)
}

func process(ctx context.Context, pool *pgxpool.Pool, names *Sender, onlyNew bool) (int, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	rows, err := tx.Query(ctx, `SELECT id, body, error FROM meta_inbound WHERE processed_at IS NULL AND (error = '' OR NOT $2)
		ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED`, ProcessBatch, onlyNew)
	if err != nil {
		return 0, err
	}
	type item struct {
		id   int64
		body []byte
		err  string // the last failure, prefixed with its try count (inboundTries)
	}
	var items []item
	for rows.Next() {
		var it item
		if err := rows.Scan(&it.id, &it.body, &it.err); err != nil {
			rows.Close()
			return 0, err
		}
		items = append(items, it)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}
	for _, it := range items {
		err := handleBody(ctx, pool, names, it.body)
		if err == nil {
			if _, err := tx.Exec(ctx, `UPDATE meta_inbound SET processed_at = NOW(), error = '' WHERE id = $1`, it.id); err != nil {
				return 0, err
			}
			continue
		}
		// A passing failure (the database, Graph) must not bury the body: a customer reply or an
		// order confirmation inside it would be lost for ever. Filing is idempotent (unique
		// message ids, claimed comments, ranked statuses, the order re-checked under its lock),
		// so the body is tried again on the next pass, up to inboundMaxTries; an unreadable body
		// can never file and is marked at once.
		tries := inboundTries(it.err) + 1
		msg := fmt.Sprintf("try %d: %s", tries, err)
		if tries >= inboundMaxTries || strings.HasPrefix(err.Error(), "parse: ") {
			if _, err := tx.Exec(ctx, `UPDATE meta_inbound SET processed_at = NOW(), error = $2 WHERE id = $1`, it.id, msg); err != nil {
				return 0, err
			}
			continue
		}
		if _, err := tx.Exec(ctx, `UPDATE meta_inbound SET error = $2 WHERE id = $1`, it.id, msg); err != nil {
			return 0, err
		}
	}
	return len(items), tx.Commit(ctx)
}

// inboundMaxTries bounds the retries of one webhook body (the worker tries them every 15 seconds,
// so this is minutes of passing failure, then the body is kept with its error for the record).
const inboundMaxTries = 10

// inboundTries reads the try count a failed body carries in its error ("try 3: ...").
func inboundTries(err string) int {
	rest, ok := strings.CutPrefix(err, "try ")
	if !ok {
		return 0
	}
	n, _, ok := strings.Cut(rest, ":")
	if !ok {
		return 0
	}
	tries, _ := strconv.Atoi(n)
	return tries
}

func handleBody(ctx context.Context, pool *pgxpool.Pool, names *Sender, body []byte) error {
	msgs, err := parseWebhook(body)
	if err != nil {
		return fmt.Errorf("parse: %w", err)
	}
	var errs []error
	for _, m := range msgs {
		if err := saveIncoming(ctx, pool, names, m); err != nil {
			errs = append(errs, err)
		}
	}
	if err := answerComments(ctx, pool, names, body); err != nil {
		errs = append(errs, err)
	}
	if err := saveAppData(ctx, pool, body); err != nil {
		errs = append(errs, err)
	}
	// Statuses after messages: an echo in the same body must exist before its delivery mark.
	updates, _ := parseStatuses(body) // the body already parsed above
	for _, u := range updates {
		if err := saveStatus(ctx, pool, names, u); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}

// rankSQL is statusRank in SQL, for the message's current status.
const rankSQL = `CASE status WHEN 'sent' THEN 1 WHEN 'delivered' THEN 2 WHEN 'failed' THEN 3 WHEN 'read' THEN 4 ELSE 0 END`

// saveStatus moves the store's sent messages forward (sent, delivered, read) or to failed, never back.
// A failed order message (sent from the outbox, so no chat row) fails its outbox row and its order.
func saveStatus(ctx context.Context, pool *pgxpool.Pool, names *Sender, u statusUpdate) error {
	var tid uuid.UUID
	err := pool.QueryRow(ctx, `SELECT tenant_id FROM meta_channel_routes WHERE external_id = $1`, u.channelExternalID).Scan(&tid)
	if errors.Is(err, pgx.ErrNoRows) {
		// No store owns this number: CoCo's own platform number (sign-up codes, subscription
		// messages). Nothing to update, but a failure must reach the logs with Meta's reason.
		if u.status == "failed" {
			slog.Error("platform whatsapp message failed", "phone_id", u.channelExternalID, "message", u.messageID, "reason", u.errText)
		}
		return nil
	}
	if err != nil {
		return err
	}
	var orderID, kind string // a failed order message, for its order once the change is saved
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		var convID uuid.UUID
		var err error
		if u.messageID != "" {
			err = tx.QueryRow(ctx, `UPDATE messages SET status = $3, error = $4
				WHERE channel_id = (SELECT id FROM meta_channels WHERE external_id = $1) AND external_id = $2
					AND direction = 'out' AND `+rankSQL+` < $5
				RETURNING conversation_id`, u.channelExternalID, u.messageID, u.status, u.errText, statusRank[u.status]).Scan(&convID)
		} else {
			// Every sent message to this contact up to the watermark; LIMIT 1 only picks the chat to refresh.
			err = tx.QueryRow(ctx, `WITH moved AS (UPDATE messages m SET status = $4
				FROM conversations c JOIN meta_channels ch ON ch.id = c.channel_id
				WHERE ch.external_id = $1 AND c.contact_external_id = $2 AND m.conversation_id = c.id
					AND m.direction = 'out' AND m.status IN ('sent', 'delivered')
					AND m.created_at <= CASE WHEN $6 = '' THEN $3
						ELSE (SELECT s.created_at FROM messages s WHERE s.channel_id = ch.id AND s.external_id = $6) END
					AND CASE m.status WHEN 'sent' THEN 1 ELSE 2 END < $5
				RETURNING m.conversation_id) SELECT conversation_id FROM moved LIMIT 1`,
				u.channelExternalID, u.contactID, u.upTo, u.status, statusRank[u.status], u.upToMid).Scan(&convID)
		}
		if errors.Is(err, pgx.ErrNoRows) && u.messageID != "" && u.status == "failed" {
			// It may come before the worker wrote the send's result (the row still handed). A repeat of a
			// confirmation or payment message marks its order again, in case the order's mark failed last
			// time (MarkSendFailed changes an order only once); other kinds only leave a note, so once.
			err = tx.QueryRow(ctx, `UPDATE whatsapp_outbox SET status = 'failed', error = $3, done_at = COALESCE(done_at, NOW())
				WHERE tenant_id = $1 AND wamid = $2
					AND (status IN ('handed', 'sent') OR (status = 'failed' AND kind IN ('confirmation', 'payment_link')))
				RETURNING COALESCE(order_id::text, ''), kind`,
				tid, u.messageID, u.errText).Scan(&orderID, &kind)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			return err
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // nothing moved: unknown message or a late, older status
		}
		if err != nil {
			return err
		}
		return events.Notify(ctx, tx, tid, "inbox.message", map[string]string{"conversationId": convID.String()})
	})
	if err != nil || orderID == "" || names == nil || names.OnWhatsAppFailed == nil {
		return err
	}
	return names.OnWhatsAppFailed(ctx, tid, orderID, kind, u.errText, u.fix)
}

// saveIncoming stores one message in its store's conversation. A message for a channel no store
// has connected is dropped: there is nobody to show it to.
func saveIncoming(ctx context.Context, pool *pgxpool.Pool, names *Sender, m incoming) error {
	if m.channelExternalID == "" || m.contactID == "" || m.messageID == "" {
		return nil
	}
	var tid uuid.UUID
	err := pool.QueryRow(ctx, `SELECT tenant_id FROM meta_channel_routes WHERE external_id = $1`, m.channelExternalID).Scan(&tid)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if m.contactName == "" && !m.fromBusiness && names != nil {
		m.contactName = names.contactName(ctx, tid, m.channelExternalID, m.contactID)
	}
	words := firstOf(m.text, m.fileName)
	preview := firstOf(words, mediaLabels[m.kind]) // for the chats list and the notification
	known := false                                 // the store still has this channel
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		var channelID uuid.UUID
		if err := tx.QueryRow(ctx, `SELECT id FROM meta_channels WHERE external_id = $1`, m.channelExternalID).Scan(&channelID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			return err
		}
		known = true
		var convID uuid.UUID
		if err := tx.QueryRow(ctx, `INSERT INTO conversations (tenant_id, channel_id, contact_external_id, contact_name, contact_phone, last_message_at)
			VALUES ($1, $2, $3, COALESCE((SELECT name FROM wa_contacts WHERE channel_id = $2 AND phone = $5), $4), $5, $6)
			ON CONFLICT (channel_id, contact_external_id) DO UPDATE SET
				contact_name = CASE WHEN EXCLUDED.contact_name <> '' THEN EXCLUDED.contact_name ELSE conversations.contact_name END,
				contact_phone = CASE WHEN EXCLUDED.contact_phone <> '' THEN EXCLUDED.contact_phone ELSE conversations.contact_phone END
			RETURNING id`, tid, channelID, m.contactID, m.contactName, m.contactPhone, m.at).Scan(&convID); err != nil {
			return err
		}
		if m.ctwaClid != "" {
			if _, err := tx.Exec(ctx, `UPDATE conversations SET ctwa_clid = $2, ctwa_at = $3 WHERE id = $1 AND (ctwa_at IS NULL OR ctwa_at <= $3)`, convID, m.ctwaClid, m.at); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `INSERT INTO wa_click_tenants (tenant_id, until) VALUES ($1, $2) ON CONFLICT (tenant_id) DO UPDATE SET until = GREATEST(wa_click_tenants.until, EXCLUDED.until)`, tid, m.at.Add(waEventWindow+24*time.Hour)); err != nil {
				return err
			}
		}
		direction, status := "in", "received"
		if m.fromBusiness {
			direction, status = "out", "sent"
		}
		var msgID uuid.UUID
		err := tx.QueryRow(ctx, `INSERT INTO messages (tenant_id, conversation_id, channel_id, external_id, direction, kind, text, status, created_at, media_source)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (channel_id, external_id) DO NOTHING RETURNING id`,
			tid, convID, channelID, m.messageID, direction, m.kind, words, status, m.at, m.media).Scan(&msgID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // a repeated webhook
		}
		if err == nil && m.media != "" {
			_, err = tx.Exec(ctx, `INSERT INTO chat_media_due (message_id, tenant_id) VALUES ($1, $2)`, msgID, tid)
			events.Wake(tx, events.WakeChatMedia)
		}
		if err != nil {
			return err
		}
		if m.fromBusiness || m.history {
			// The store's own message, or an old chat synced from the app: placed in time, no unread, no
			// bell, and no reply window (Meta opens it only for messages received through the Cloud API).
			_, err = tx.Exec(ctx, `UPDATE conversations SET last_message_at = GREATEST(last_message_at, $2),
				last_text = CASE WHEN $2 >= last_message_at THEN $3 ELSE last_text END WHERE id = $1`, convID, m.at, preview)
		} else {
			var unread int
			var who string
			err = tx.QueryRow(ctx, `UPDATE conversations SET last_message_at = GREATEST(last_message_at, $2),
				last_text = CASE WHEN $2 >= last_message_at THEN $3 ELSE last_text END,
				last_customer_message_at = GREATEST(COALESCE(last_customer_message_at, $2), $2), unread = unread + 1 WHERE id = $1
				RETURNING unread, COALESCE(NULLIF(contact_name, ''), contact_phone)`, convID, m.at, preview).Scan(&unread, &who)
			// One bell notification when a chat starts waiting, not one per message.
			// A button tap answers a template (the order confirmation): its own notice says what happened,
			// and it never silences the question typed after it. A tap with no number (a Messenger menu)
			// answers no order, so it rings like a message.
			answers := m.contactPhone != ""
			ring := err == nil && !(answers && (m.kind == "button" || m.kind == "interactive"))
			if ring && unread > 1 {
				err = tx.QueryRow(ctx, `SELECT NOT EXISTS (SELECT 1 FROM (SELECT kind FROM messages
					WHERE tenant_id = $1 AND conversation_id = $2 AND direction = 'in' AND external_id <> $3
					ORDER BY created_at DESC LIMIT $4) waiting WHERE NOT $5 OR kind NOT IN ('button', 'interactive'))`,
					tid, convID, m.messageID, unread-1, answers).Scan(&ring)
			}
			if err == nil && ring {
				err = notify.AddInTx(ctx, tx, tid, notify.KindMessage, "رسالة جديدة من "+who, preview, "/messages?c="+convID.String(), "msg:"+m.messageID)
			}
		}
		if err != nil {
			return err
		}
		return events.Notify(ctx, tx, tid, "inbox.message", map[string]string{"conversationId": convID.String()})
	})
	// The customer's WhatsApp answer moves the order waiting for it. A replayed webhook applies it
	// again (so a failed apply is retried); CustomerReply re-checks the order under its lock.
	if err == nil && known && !m.fromBusiness && !m.history && m.contactPhone != "" && names != nil && names.OnWhatsAppReply != nil {
		err = names.OnWhatsAppReply(ctx, tid, m.contactPhone, m.button, m.text)
	}
	return err
}

// InboundKeep: webhook bodies are kept this long after filing, then removed (Cleanup).
const InboundKeep = 7 * 24 * time.Hour

// Cleanup removes filed webhook bodies older than InboundKeep; the messages themselves stay.
func Cleanup(ctx context.Context, pool *pgxpool.Pool) (int64, error) {
	tag, err := pool.Exec(ctx, `DELETE FROM meta_inbound WHERE processed_at < NOW() - $1::interval`, InboundKeep.String())
	return tag.RowsAffected(), err
}

// contactName asks Graph for the name of a Messenger or Instagram contact the store has no name
// for yet, once, on the chat's first message. Any failure leaves the name empty; the chat still shows.
func (s *Sender) contactName(ctx context.Context, tid uuid.UUID, channelExt, contactID string) string {
	var kind string
	var known bool
	var sealed []byte
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT ch.kind, ch.sealed_token, c.id IS NOT NULL
			FROM meta_channels ch LEFT JOIN conversations c ON c.channel_id = ch.id AND c.contact_external_id = $2
			WHERE ch.external_id = $1`, channelExt, contactID).Scan(&kind, &sealed, &known)
	})
	if err != nil || kind == "whatsapp" || known {
		return ""
	}
	token, err := s.seal.open(tid, channelExt, sealed)
	if err != nil {
		return ""
	}
	fields := "name"
	if kind == "instagram" {
		fields = "name,username"
	}
	var out struct{ Name, Username string }
	if graph(ctx, "GET", "/"+contactID, url.Values{"fields": {fields}, "access_token": {token}}, nil, &out) != nil {
		return ""
	}
	if out.Name != "" {
		return out.Name
	}
	return out.Username
}
