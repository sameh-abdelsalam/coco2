package metachannels

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/db"
	"koko/services/api/internal/events"
)

// ProcessBatch is how many webhook bodies one worker pass takes.
const ProcessBatch = 100

// Process moves waiting webhook bodies into each store's conversations. Several workers can run
// it at once (SKIP LOCKED); a retried webhook never doubles a message (unique message id).
// It returns how many bodies it handled. names, when set, fills a new Messenger or Instagram
// contact's name (their webhooks carry only an id).
func Process(ctx context.Context, pool *pgxpool.Pool, names *Sender) (int, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	rows, err := tx.Query(ctx, `SELECT id, body FROM meta_inbound WHERE processed_at IS NULL
		ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED`, ProcessBatch)
	if err != nil {
		return 0, err
	}
	type item struct {
		id   int64
		body []byte
	}
	var items []item
	for rows.Next() {
		var it item
		if err := rows.Scan(&it.id, &it.body); err != nil {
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
		msg := ""
		if err := handleBody(ctx, pool, names, it.body); err != nil {
			msg = err.Error()
		}
		if _, err := tx.Exec(ctx, `UPDATE meta_inbound SET processed_at = NOW(), error = $2 WHERE id = $1`, it.id, msg); err != nil {
			return 0, err
		}
	}
	return len(items), tx.Commit(ctx)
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
	return errors.Join(errs...)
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
	return db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		var channelID uuid.UUID
		if err := tx.QueryRow(ctx, `SELECT id FROM meta_channels WHERE external_id = $1`, m.channelExternalID).Scan(&channelID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			return err
		}
		var convID uuid.UUID
		if err := tx.QueryRow(ctx, `INSERT INTO conversations (tenant_id, channel_id, contact_external_id, contact_name, contact_phone, last_message_at)
			VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (channel_id, contact_external_id) DO UPDATE SET
				contact_name = CASE WHEN EXCLUDED.contact_name <> '' THEN EXCLUDED.contact_name ELSE conversations.contact_name END,
				contact_phone = CASE WHEN EXCLUDED.contact_phone <> '' THEN EXCLUDED.contact_phone ELSE conversations.contact_phone END
			RETURNING id`, tid, channelID, m.contactID, m.contactName, m.contactPhone, m.at).Scan(&convID); err != nil {
			return err
		}
		direction, status := "in", "received"
		if m.fromBusiness {
			direction, status = "out", "sent"
		}
		tag, err := tx.Exec(ctx, `INSERT INTO messages (tenant_id, conversation_id, channel_id, external_id, direction, kind, text, status, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (channel_id, external_id) DO NOTHING`,
			tid, convID, channelID, m.messageID, direction, m.kind, m.text, status, m.at)
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		if m.fromBusiness {
			_, err = tx.Exec(ctx, `UPDATE conversations SET last_message_at = GREATEST(last_message_at, $2),
				last_text = CASE WHEN $2 >= last_message_at THEN $3 ELSE last_text END WHERE id = $1`, convID, m.at, m.text)
		} else {
			_, err = tx.Exec(ctx, `UPDATE conversations SET last_message_at = GREATEST(last_message_at, $2),
				last_text = CASE WHEN $2 >= last_message_at THEN $3 ELSE last_text END,
				last_customer_message_at = GREATEST(COALESCE(last_customer_message_at, $2), $2), unread = unread + 1 WHERE id = $1`, convID, m.at, m.text)
		}
		if err != nil {
			return err
		}
		return events.Notify(ctx, tx, tid, "inbox.message", map[string]string{"conversationId": convID.String()})
	})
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
