package metachannels

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
)

// SendBatch is how many replies one sender pass takes.
const SendBatch = 50

// maxAttempts: after this many failures a reply is marked failed and shown so in the thread.
const maxAttempts = 5

// Sender sends queued replies through the Graph API: Messenger and Instagram with the page's own
// token, WhatsApp with CoCo's permanent system-user token (see Config.SystemToken).
type Sender struct {
	pool        *pgxpool.Pool
	seal        *sealer
	systemToken string
	media       mediaStore // the chats' files (media.go); off until WithMedia
	// OnWhatsAppReply applies a customer's WhatsApp answer to the order waiting for it: the
	// payload of a confirmation button, or the text (1, 2, 3). Set by the worker; nil does nothing.
	OnWhatsAppReply func(ctx context.Context, tid uuid.UUID, phone, payload, text string) error
	// OnWhatsAppFailed marks the order of a message Meta reports failed after it was sent (no
	// payment method, a number not on WhatsApp, ...), with the reason and its fix. Set by the worker.
	OnWhatsAppFailed func(ctx context.Context, tid uuid.UUID, orderID, kind, reason, fix string) error
}

func NewSender(pool *pgxpool.Pool, appSecret, systemToken string) (*Sender, error) {
	s, err := newSealer(appSecret)
	if err != nil {
		return nil, err
	}
	return &Sender{pool: pool, seal: s, systemToken: systemToken}, nil
}

// sendLease: a claimed reply is not picked again for this long, so a worker that stops mid-send
// leaves it for another worker later. It must outlast the whole batch: SendBatch replies sent one
// by one, each up to the 20s Graph timeout, is over 16 minutes.
const sendLease = 20 * time.Minute

// SendDue sends the replies that are due. Claiming is one short transaction (SKIP LOCKED), and each
// send is recorded on its own right after it, so no lock or open transaction waits on Meta.
// It returns how many it took.
func (s *Sender) SendDue(ctx context.Context) (int, error) {
	rows, err := s.pool.Query(ctx, `WITH due AS (SELECT message_id, next_try_at AS was FROM meta_outbox WHERE next_try_at <= NOW()
			ORDER BY next_try_at LIMIT $1 FOR UPDATE SKIP LOCKED)
		UPDATE meta_outbox o SET attempts = o.attempts + 1, next_try_at = NOW() + $2::interval FROM due WHERE o.message_id = due.message_id
		RETURNING o.message_id, o.tenant_id, o.attempts, due.was`, SendBatch, sendLease.String())
	if err != nil {
		return 0, err
	}
	type job struct {
		id, tid  uuid.UUID
		attempts int
		was      time.Time
	}
	var jobs []job
	for rows.Next() {
		var j job
		if err := rows.Scan(&j.id, &j.tid, &j.attempts, &j.was); err != nil {
			rows.Close()
			return 0, err
		}
		jobs = append(jobs, j)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}
	// RETURNING gives rows in any order; two quick replies must reach the customer as written.
	slices.SortFunc(jobs, func(a, b job) int { return a.was.Compare(b.was) })
	for _, j := range jobs {
		sendErr := s.sendOne(ctx, j.tid, j.id)
		var se *sendError
		if sendErr == nil || j.attempts >= maxAttempts || tokenRevoked(sendErr) || errors.Is(sendErr, errGone) ||
			(errors.As(sendErr, &se) && !se.Temporary()) {
			// The failure is recorded before the outbox row goes: deleting first and then
			// failing to record left the reply queued for ever with nothing to send it.
			if sendErr != nil {
				s.fail(ctx, j.tid, j.id, sendErr)
			}
			if _, err := s.pool.Exec(ctx, `DELETE FROM meta_outbox WHERE message_id = $1`, j.id); err != nil {
				return 0, err
			}
			continue
		}
		// Retry after 30 s, 1, 2, 4 minutes.
		wait := time.Duration(30<<(j.attempts-1)) * time.Second
		if _, err := s.pool.Exec(ctx, `UPDATE meta_outbox SET next_try_at = NOW() + $2::interval WHERE message_id = $1`, j.id, wait.String()); err != nil {
			return 0, err
		}
	}
	return len(jobs), nil
}

var errGone = errors.New("metachannels: message or channel is gone")

type outgoing struct {
	kind, channelExt, contact, text string
	mediaKind, mediaKey, mediaURL   string // a picture, video or voice instead of a plain text
	tokenEnc                        []byte
	lastCustomer                    *time.Time
	convID, channelID               uuid.UUID
}

func (s *Sender) sendOne(ctx context.Context, tid, msgID uuid.UUID) error {
	var o outgoing
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT ch.kind, ch.external_id, ch.sealed_token, ch.id, c.contact_external_id, c.id, m.text, c.last_customer_message_at, m.kind, m.media_key
			FROM messages m JOIN conversations c ON c.id = m.conversation_id JOIN meta_channels ch ON ch.id = m.channel_id
			WHERE m.id = $1 AND m.status = 'queued' AND ch.status = 'connected'`, msgID).
			Scan(&o.kind, &o.channelExt, &o.tokenEnc, &o.channelID, &o.contact, &o.convID, &o.text, &o.lastCustomer, &o.mediaKind, &o.mediaKey)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return errGone
	}
	if err != nil {
		return err
	}
	if !canReply(o.kind, o.lastCustomer, time.Now()) {
		// The window closed while the reply waited (queueing checked it, sending may be minutes
		// later): Meta would refuse it, and a HUMAN_AGENT tag past 7 days is not allowed either.
		return &sendError{reason: "انتهت مدة الرد على آخر رسالة من العميل، ولم تُرسل الرسالة."}
	}
	if o.mediaKey != "" {
		o.mediaURL = s.media.link(o.mediaKey)
	}
	if o.kind == "whatsapp" {
		if s.systemToken == "" {
			return errors.New("metachannels: META_SYSTEM_TOKEN is not set")
		}
		externalID, err := deliver(ctx, o, s.systemToken)
		var ge *graphError
		if tokenRevoked(err) || (errors.As(err, &ge) && (ge.Code == 10 || ge.Code == 200)) {
			// CoCo's own token failing, or short of a permission, is the platform's to fix, never the merchant's reconnect.
			return fmt.Errorf("whatsapp system token: %v", err)
		}
		if err != nil {
			return classify(err) // a final refusal is told at once, with its reason
		}
		return s.markSent(ctx, tid, msgID, o, externalID)
	}
	token, err := s.seal.open(tid, o.channelExt, o.tokenEnc)
	if err != nil {
		return err
	}
	externalID, err := deliver(ctx, o, token)
	if tokenRevoked(err) {
		_ = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
			tag, err := tx.Exec(ctx, `UPDATE meta_channels SET status = 'needs_reconnect' WHERE id = $1 AND status <> 'needs_reconnect'`, o.channelID)
			if err != nil || tag.RowsAffected() == 0 {
				return err
			}
			if err := events.Notify(ctx, tx, tid, "meta.changed", nil); err != nil {
				return err
			}
			page, link := "فيسبوك وإنستجرام", "/settings/social"
			if o.kind == "whatsapp" {
				page, link = "رقم واتساب", "/settings/whatsapp"
			}
			return notify.AddInTx(ctx, tx, tid, notify.KindChannel, "انقطع ربط قناة الرسائل", "رفضت Meta الإرسال؛ أعد الربط من الإعدادات، صفحة «"+page+"»، لتعود الرسائل.", link, "")
		})
	}
	if err != nil {
		return err
	}
	return s.markSent(ctx, tid, msgID, o, externalID)
}

// markSent records Meta's id for a sent reply.
func (s *Sender) markSent(ctx context.Context, tid, msgID uuid.UUID, o outgoing, externalID string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE messages SET external_id = $2, status = 'sent', error = '' WHERE id = $1 AND status = 'queued'
			AND NOT EXISTS (SELECT 1 FROM messages WHERE channel_id = $3 AND external_id = $2)`, msgID, externalID, o.channelID)
		if err == nil && tag.RowsAffected() == 0 {
			// Meta's echo of this reply arrived first and is already stored: keep that one, with its
			// own copy of the file; ours is left to the daily sweep.
			if o.mediaKey != "" {
				if _, err := tx.Exec(ctx, `UPDATE uploaded_images SET used_at = NULL WHERE key = $1`, o.mediaKey); err != nil {
					return err
				}
			}
			_, err = tx.Exec(ctx, `DELETE FROM messages WHERE id = $1 AND status = 'queued'`, msgID)
		}
		if err != nil {
			return err
		}
		return events.Notify(ctx, tx, tid, "inbox.message", map[string]string{"conversationId": o.convID.String()})
	})
}

// deliver sends one text or file and answers Meta's message id.
func deliver(ctx context.Context, o outgoing, token string) (string, error) {
	q := url.Values{"access_token": {token}}
	if o.kind == "whatsapp" {
		var res struct {
			Messages []struct {
				ID string `json:"id"`
			} `json:"messages"`
		}
		body := map[string]any{"messaging_product": "whatsapp", waRecipientKey(o.contact): o.contact, "type": "text", "text": map[string]string{"body": o.text}}
		if o.mediaURL != "" {
			file := map[string]any{"link": o.mediaURL}
			if o.text != "" {
				file["caption"] = o.text
			}
			if strings.HasSuffix(o.mediaKey, ".ogg") {
				file["voice"] = true // shown as a voice note, not a sound file
			}
			delete(body, "text")
			body["type"], body[o.mediaKind] = o.mediaKind, file
		}
		err := graph(ctx, http.MethodPost, "/"+o.channelExt+"/messages", q, body, &res)
		if err != nil {
			return "", err
		}
		if len(res.Messages) == 0 {
			return "", errors.New("metachannels: no message id")
		}
		return res.Messages[0].ID, nil
	}
	// Messenger and Instagram both send from the page with the page token.
	var res struct {
		MessageID string `json:"message_id"`
	}
	body := map[string]any{
		"recipient": map[string]string{"id": o.contact}, "messaging_type": "RESPONSE",
		"message": map[string]string{"text": o.text},
	}
	if o.mediaURL != "" {
		body["message"] = map[string]any{"attachment": map[string]any{"type": o.mediaKind, "payload": map[string]any{"url": o.mediaURL}}}
	}
	if needsHumanAgent(o.kind, o.lastCustomer, time.Now()) {
		// Only replies a person typed in the inbox reach here, as HUMAN_AGENT requires.
		body["messaging_type"], body["tag"] = "MESSAGE_TAG", "HUMAN_AGENT"
	}
	err := graph(ctx, http.MethodPost, "/me/messages", q, body, &res)
	if err != nil {
		return "", err
	}
	if res.MessageID == "" {
		return "", errors.New("metachannels: no message id")
	}
	return res.MessageID, nil
}

func (s *Sender) fail(ctx context.Context, tid, msgID uuid.UUID, cause error) {
	reason := "تعذّر إرسال الرسالة."
	if tokenRevoked(cause) {
		reason = "انتهى ربط القناة، أعد ربطها من صفحة الرسائل، تبويب القنوات."
	}
	var se *sendError
	if errors.As(cause, &se) && se.reason != "" && !se.retry { // a passing error says «tried again», no longer true
		reason = se.reason
	}
	_ = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var convID uuid.UUID
		// Only a still-queued reply fails: a retry after markSent (the outbox row not yet
		// deleted when the worker stopped) must not turn a sent reply into a failed one.
		if err := tx.QueryRow(ctx, `UPDATE messages SET status = 'failed', error = $2 WHERE id = $1 AND status = 'queued' RETURNING conversation_id`, msgID, reason).Scan(&convID); err != nil {
			return err
		}
		return events.Notify(ctx, tx, tid, "inbox.message", map[string]string{"conversationId": convID.String()})
	})
}
