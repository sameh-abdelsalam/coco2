package metachannels

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// Order confirmation through the official WhatsApp connect (plan W1/W2, PLAN_wa_messages): the store
// picks one of its officially connected numbers; CoCo creates every message template (templates.go)
// on that number's account, and the order steps send them (wasend.go). The customer's button comes
// back on the webhook (parse.go, OnWhatsAppReply).

type confirmChannel struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type confirmView struct {
	Channels       []confirmChannel `json:"channels"`
	ChannelID      string           `json:"channelId,omitempty"`
	TemplateStatus string           `json:"templateStatus,omitempty"` // APPROVED, PENDING, REJECTED, ...
	TemplateReason string           `json:"templateReason,omitempty"`
	QuickLinked    bool             `json:"quickLinked"` // the quick link (QR) is connected: remove it first
}

// quickLinked answers whether the store's number is linked the quick way (CoCo Done).
func quickLinked(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (bool, error) {
	var state string
	err := tx.QueryRow(ctx, `SELECT state FROM whatsapp_links WHERE tenant_id = $1`, tid).Scan(&state)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return state == "connected", err
}

// confirmState answers the store's official numbers, the one used for confirmations and the review
// of its confirmation request template, read again from Meta while Meta has not decided.
func (h *Handler) confirmState(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	view := confirmView{Channels: []confirmChannel{}}
	var waba string
	err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id::text, name, confirmations, waba_id FROM meta_channels
			WHERE tenant_id = $1 AND kind = 'whatsapp' AND status = 'connected' ORDER BY connected_at`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var c confirmChannel
			var on bool
			var wb string
			if err := rows.Scan(&c.ID, &c.Name, &on, &wb); err != nil {
				return err
			}
			view.Channels = append(view.Channels, c)
			if on {
				view.ChannelID, waba = c.ID, wb
			}
		}
		if err := rows.Err(); err != nil {
			return err
		}
		if view.TemplateStatus, view.TemplateReason, err = mainTemplate(ctx, tx, tid, waba); err != nil {
			return err
		}
		view.QuickLinked, err = quickLinked(ctx, tx, tid)
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	// Meta is asked at most once every two minutes (templateAccount's stale), not on every
	// read of this page while a review is pending.
	_, stale, _ := h.templateAccount(ctx, tid)
	if stale && view.ChannelID != "" && view.TemplateStatus != "APPROVED" && view.TemplateStatus != "REJECTED" && waba != "" && h.cfg.SystemToken != "" {
		if syncTemplates(ctx, h.pool, h.cfg.SystemToken, tid, waba) == nil {
			_ = db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
				view.TemplateStatus, view.TemplateReason, err = mainTemplate(ctx, tx, tid, waba)
				return err
			})
		}
	}
	httpx.JSON(w, http.StatusOK, view)
}

// useForConfirmations makes one official number send the confirmations: the quick link must be
// removed first; the message templates are created on its account in the background.
func (h *Handler) useForConfirmations(w http.ResponseWriter, r *http.Request) {
	var in struct {
		ChannelID string `json:"channelId"`
	}
	if httpx.DecodeJSON(r, &in, 1<<10) != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات غير صالحة.", nil)
		return
	}
	cid, err := uuid.Parse(in.ChannelID)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "اختر رقم واتساب.", nil)
		return
	}
	ctx, tid := r.Context(), auth.TenantID(r)
	if h.cfg.SystemToken == "" {
		httpx.Error(w, http.StatusServiceUnavailable, "not_ready", "الربط المعتمد غير متاح حاليًا.", nil)
		return
	}
	// The checks and the switch are one transaction holding the channel row: checked in one
	// transaction and switched in another, a disconnect or a quick link in between left
	// confirmations on a number that cannot send, or both ways on at once.
	var waba string
	errQuick := errors.New("quick linked")
	errNoWaba := errors.New("no waba")
	err = db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT waba_id FROM meta_channels WHERE tenant_id = $1 AND id = $2 AND kind = 'whatsapp' AND status = 'connected' FOR UPDATE`, tid, cid).Scan(&waba); err != nil {
			return err
		}
		if waba == "" {
			return errNoWaba
		}
		linked, err := quickLinked(ctx, tx, tid)
		if err != nil {
			return err
		}
		if linked {
			return errQuick
		}
		if _, err := tx.Exec(ctx, `UPDATE meta_channels SET confirmations = false WHERE tenant_id = $1 AND id <> $2 AND confirmations`, tid, cid); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE meta_channels SET confirmations = true WHERE tenant_id = $1 AND id = $2`, tid, cid)
		return err
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.Error(w, http.StatusBadRequest, "bad_request", "الرقم غير مربوط بالربط المعتمد.", nil)
		return
	case errors.Is(err, errQuick):
		httpx.Error(w, http.StatusConflict, "quick_linked", "ألغِ الربط السريع لواتساب أولًا، ثم استخدم الربط المعتمد.", nil)
		return
	case errors.Is(err, errNoWaba):
		httpx.Error(w, http.StatusConflict, "reconnect", "أعد ربط الرقم من «رقم واتساب» في الإعدادات ليُستخدم في التأكيد.", nil)
		return
	case err != nil:
		httpx.Internal(w)
		return
	}
	// Every message template is created on the account in the background (about 50 Graph calls);
	// the page reads their review with confirmState. Bounded, so a stuck Meta cannot pile up
	// goroutines on repeated saves.
	go func(ctx context.Context) {
		ctx, cancel := context.WithTimeout(ctx, 10*time.Minute)
		defer cancel()
		if err := ensureTemplates(ctx, h, tid, waba, ""); err != nil {
			slog.Error("whatsapp templates", "tenant", tid, "error", err)
		}
	}(context.WithoutCancel(ctx))
	w.WriteHeader(http.StatusNoContent)
}

// stopConfirmations takes the official number off the confirmations; the quick link can be used again.
func (h *Handler) stopConfirmations(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE meta_channels SET confirmations = false WHERE tenant_id = $1 AND confirmations`, tid)
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// mainTemplate is the review of the confirmation request template, the one every store needs first.
func mainTemplate(ctx context.Context, tx pgx.Tx, tid uuid.UUID, waba string) (status, reason string, err error) {
	if waba == "" {
		return "", "", nil
	}
	c, _ := FindCopy("order_confirm")
	err = tx.QueryRow(ctx, `SELECT status, reason FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2 AND name = $3`, tid, waba, c.Name).Scan(&status, &reason)
	if errors.Is(err, pgx.ErrNoRows) {
		return "PENDING", "", nil
	}
	return status, reason, err
}

// confirmRoutes are mounted with the owner's routes.
func (h *Handler) confirmRoutes(r chi.Router) {
	r.Get("/meta/whatsapp/confirmations", h.confirmState)
	r.Put("/meta/whatsapp/confirmations", h.useForConfirmations)
	r.Delete("/meta/whatsapp/confirmations", h.stopConfirmations)
}

// SendOutbox sends one outbox message of the store through its official confirmations number: an
// order step's message as its template (data, wasend.go), anything else as text, which Meta takes
// only inside the 24 hours after the customer's last message. The WhatsApp worker calls it.
// It answers Meta's message id; a failure says whether it passes (Temporary) and the merchant's
// reason (send_errors.go).
func (s *Sender) SendOutbox(ctx context.Context, tid uuid.UUID, kind, orderID, phone, text string, data []byte) (string, error) {
	wamid, err := s.sendOutbox(ctx, tid, phone, text, data)
	return wamid, classify(err)
}

func (s *Sender) sendOutbox(ctx context.Context, tid uuid.UUID, phone, text string, data []byte) (string, error) {
	if len(data) > 0 {
		return s.sendTemplate(ctx, tid, phone, data)
	}
	if s.systemToken == "" {
		return "", &sendError{reason: "الربط المعتمد غير متاح حاليًا"}
	}
	var phoneID string
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT external_id FROM meta_channels WHERE tenant_id = $1 AND confirmations AND status = 'connected'`, tid).Scan(&phoneID)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", &sendError{reason: "رقم واتساب الرسمي للتأكيد غير مربوط", fix: "reconnect"}
	}
	if err != nil {
		return "", err
	}
	body := map[string]any{"messaging_product": "whatsapp", "to": phone, "type": "text", "text": map[string]string{"body": text}}
	return sendWA(ctx, phoneID, s.systemToken, body)
}

// sendWA posts one WhatsApp message and answers Meta's id for it (wamid), which its later
// delivery webhooks name.
func sendWA(ctx context.Context, phoneID, token string, body any) (string, error) {
	var out sentIDs
	if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(phoneID)+"/messages", url.Values{"access_token": {token}}, body, &out); err != nil {
		return "", err
	}
	if len(out.Messages) == 0 {
		return "", nil
	}
	return out.Messages[0].ID, nil
}

// sentIDs is Meta's answer to a send. An answer that cannot be read never fails the send: the
// message went out, and sending it again would reach the customer twice.
type sentIDs struct {
	Messages []struct {
		ID string `json:"id"`
	} `json:"messages"`
}

func (s *sentIDs) UnmarshalJSON(b []byte) error {
	type plain sentIDs
	var p plain
	if json.Unmarshal(b, &p) == nil {
		*s = sentIDs(p)
	}
	return nil
}
