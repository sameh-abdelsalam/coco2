package metachannels

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/platform/httpx"
)

// replyWindow: Meta lets a business answer freely only within 24 hours of the customer's last message.
// Messenger and Instagram allow a person's reply up to 7 days with the HUMAN_AGENT tag (plan C3).
const (
	replyWindow      = 24 * time.Hour
	humanAgentWindow = 7 * 24 * time.Hour
)

// InboxPageSize matches the dashboard tables.
const InboxPageSize = 30

// threadLimit caps one thread read. shortcut: newest 200 only; page older messages when a chat outgrows it.
const threadLimit = 200

// maxReply is Meta's text limit for Messenger and Instagram (WhatsApp allows more).
const maxReply = 1000

// InboxRoutes: the merchant's chats (permission inbox.reply).
func (h *Handler) InboxRoutes(r chi.Router) {
	r.Get("/conversations", h.listConversations)
	r.Get("/conversations/{id}/messages", h.thread)
	r.Post("/conversations/{id}/messages", h.reply)
	r.Post("/conversations/{id}/media", h.replyMedia)
	r.Post("/conversations/{id}/read", h.markRead)
}

// Conversation is one chat in the list.
type Conversation struct {
	ID          string    `json:"id"`
	Kind        string    `json:"kind"` // whatsapp | messenger | instagram
	ChannelName string    `json:"channelName"`
	ContactName string    `json:"contactName"`
	Phone       string    `json:"phone"`
	LastText    string    `json:"lastText"`
	LastAt      time.Time `json:"lastAt"`
	Unread      int       `json:"unread"`
	CanReply    bool      `json:"canReply"`
	// HumanAgent: past 24 hours on Messenger or Instagram; a person's reply still goes out (7 days).
	HumanAgent bool `json:"humanAgent,omitempty"`
}

// Message is one message in a thread.
type Message struct {
	ID        string    `json:"id"`
	Direction string    `json:"direction"` // in | out
	Kind      string    `json:"kind"`
	Text      string    `json:"text"`
	Status    string    `json:"status"` // received | queued | sent | delivered | read | failed
	Error     string    `json:"error,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
	MediaURL  string    `json:"mediaUrl,omitempty"`
	MediaType string    `json:"mediaType,omitempty"`
	// MediaPending: the customer's file is still being copied from Meta.
	MediaPending bool `json:"mediaPending,omitempty"`
}

func canReply(kind string, last *time.Time, now time.Time) bool {
	limit := replyWindow
	if kind != "whatsapp" {
		limit = humanAgentWindow
	}
	return last != nil && now.Sub(*last) < limit
}

// needsHumanAgent: a Messenger or Instagram reply past the 24 hours goes out with the HUMAN_AGENT tag.
func needsHumanAgent(kind string, last *time.Time, now time.Time) bool {
	return kind != "whatsapp" && last != nil && now.Sub(*last) >= replyWindow
}

func (h *Handler) listConversations(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	page = max(page, 1)
	// ?c= reads one chat, wherever it is in the list (a link from a notification).
	one, _ := uuid.Parse(r.URL.Query().Get("c"))
	where, args := "", []any{InboxPageSize, (page - 1) * InboxPageSize}
	if one != uuid.Nil {
		where, args = "WHERE c.id = $3", []any{1, 0, one}
	}
	out := []Conversation{}
	total := 0
	now := time.Now()
	err := db.WithTenantTx(r.Context(), h.pool, auth.TenantID(r), func(tx pgx.Tx) error {
		if err := tx.QueryRow(r.Context(), `SELECT COUNT(*) FROM conversations c JOIN meta_channels ch ON ch.id = c.channel_id`).Scan(&total); err != nil {
			return err
		}
		rows, err := tx.Query(r.Context(), `SELECT c.id, ch.kind, ch.name, c.contact_name, c.contact_phone, c.last_message_at,
				c.last_customer_message_at, c.unread, c.last_text
			FROM conversations c JOIN meta_channels ch ON ch.id = c.channel_id `+where+`
			ORDER BY c.last_message_at DESC LIMIT $1 OFFSET $2`, args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var c Conversation
			var lastCustomer *time.Time
			if err := rows.Scan(&c.ID, &c.Kind, &c.ChannelName, &c.ContactName, &c.Phone, &c.LastAt, &lastCustomer, &c.Unread, &c.LastText); err != nil {
				return err
			}
			c.CanReply = canReply(c.Kind, lastCustomer, now)
			c.HumanAgent = c.CanReply && needsHumanAgent(c.Kind, lastCustomer, now)
			out = append(out, c)
		}
		return rows.Err()
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out, "total": total, "pageSize": InboxPageSize})
}

func (h *Handler) thread(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "المحادثة غير موجودة.", nil)
		return
	}
	out := []Message{}
	err = db.WithTenantTx(r.Context(), h.pool, auth.TenantID(r), func(tx pgx.Tx) error {
		rows, err := tx.Query(r.Context(), `SELECT id, direction, kind, text, status, error, created_at, media_key, media_type, media_source <> '' FROM (
				SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT $2) t
			ORDER BY created_at`, id, threadLimit)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var m Message
			var key string
			if err := rows.Scan(&m.ID, &m.Direction, &m.Kind, &m.Text, &m.Status, &m.Error, &m.CreatedAt, &key, &m.MediaType, &m.MediaPending); err != nil {
				return err
			}
			if key != "" {
				m.MediaURL = h.media.link(key)
			}
			out = append(out, m)
		}
		return rows.Err()
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

// reply queues a text answer; the worker sends it (SendDue) and the thread shows its status.
func (h *Handler) reply(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "المحادثة غير موجودة.", nil)
		return
	}
	var in struct {
		Text string `json:"text"`
	}
	if err := httpx.DecodeJSON(r, &in, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "تعذّر قراءة الرسالة.", nil)
		return
	}
	text := strings.TrimSpace(in.Text)
	if text == "" || utf8.RuneCountInString(text) > maxReply {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "اكتب الرسالة.", map[string]string{"text": "الرسالة مطلوبة، بحد أقصى 1000 حرف."})
		return
	}
	msg, err := h.queue(r, id, Message{Kind: "text", Text: text}, "")
	answerQueued(w, msg, err)
}

var errClosed, errReconnect = errors.New("closed"), errors.New("reconnect")

// queue writes one answer to a chat for the worker to send; mediaKey is its stored file, if any.
func (h *Handler) queue(r *http.Request, id uuid.UUID, msg Message, mediaKey string) (Message, error) {
	tid := auth.TenantID(r)
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		var channelID uuid.UUID
		var lastCustomer *time.Time
		var channelStatus, kind string
		if err := tx.QueryRow(r.Context(), `SELECT c.channel_id, c.last_customer_message_at, ch.status, ch.kind
			FROM conversations c JOIN meta_channels ch ON ch.id = c.channel_id WHERE c.id = $1 FOR UPDATE OF c`, id).Scan(&channelID, &lastCustomer, &channelStatus, &kind); err != nil {
			return err
		}
		if channelStatus != "connected" {
			return errReconnect
		}
		if !canReply(kind, lastCustomer, time.Now()) {
			return errClosed
		}
		msg.Direction, msg.Status = "out", "queued"
		if err := tx.QueryRow(r.Context(), `INSERT INTO messages (tenant_id, conversation_id, channel_id, external_id, direction, kind, text, status, media_key, media_type)
			VALUES ($1, $2, $3, 'local:' || gen_random_uuid(), 'out', $4, $5, 'queued', $6, $7) RETURNING id, created_at`,
			tid, id, channelID, msg.Kind, msg.Text, mediaKey, msg.MediaType).Scan(&msg.ID, &msg.CreatedAt); err != nil {
			return err
		}
		if mediaKey != "" {
			if err := h.media.list(r.Context(), tx, tid, mediaKey); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(r.Context(), `UPDATE conversations SET last_message_at = NOW(), last_text = $2, unread = 0 WHERE id = $1`, id, firstOf(msg.Text, mediaLabels[msg.Kind])); err != nil {
			return err
		}
		if err := notify.ReadChatInTx(r.Context(), tx, r, id); err != nil {
			return err
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO meta_outbox (message_id, tenant_id) VALUES ($1, $2)`, msg.ID, tid); err != nil {
			return err
		}
		events.Wake(tx, events.WakeMetaSend)
		return events.Notify(r.Context(), tx, tid, "inbox.message", map[string]string{"conversationId": id.String()})
	})
	return msg, err
}

func answerQueued(w http.ResponseWriter, msg Message, err error) {
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.Error(w, http.StatusNotFound, "not_found", "المحادثة غير موجودة.", nil)
	case errors.Is(err, errReconnect):
		httpx.Error(w, http.StatusConflict, "needs_reconnect", "انتهى ربط هذه القناة. أعد ربطها من تبويب القنوات ثم أرسل الرد.", nil)
	case errors.Is(err, errClosed):
		httpx.Error(w, http.StatusConflict, "window_closed", "انتهت مدة الرد على آخر رسالة من العميل، ولا يمكن الرد حتى يرسل رسالة جديدة.", nil)
	case err != nil:
		httpx.Internal(w)
	default:
		httpx.JSON(w, http.StatusCreated, msg)
	}
}

func (h *Handler) markRead(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "المحادثة غير موجودة.", nil)
		return
	}
	err = db.WithTenantTx(r.Context(), h.pool, auth.TenantID(r), func(tx pgx.Tx) error {
		if err := notify.ReadChatInTx(r.Context(), tx, r, id); err != nil {
			return err
		}
		tag, err := tx.Exec(r.Context(), `UPDATE conversations SET unread = 0 WHERE id = $1 AND unread > 0`, id)
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		// Other dashboards of the store drop the unread mark too.
		return events.Notify(r.Context(), tx, auth.TenantID(r), "inbox.read", map[string]string{"conversationId": id.String()})
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
