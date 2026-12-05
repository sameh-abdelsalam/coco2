package metachannels

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/httpx"
	"koko/services/api/internal/platform/money"
)

// Order confirmation through the official WhatsApp connect (plan W1/W2): the store picks one of its
// officially connected numbers; CoCo creates the template below on that number's account, and once
// Meta approves it the confirmation request goes out as that template with three quick-reply
// buttons. The customer's button comes back on the webhook (parse.go, OnWhatsAppReply).

// ConfirmTemplate is the confirmation request template (utility, Arabic).
const ConfirmTemplate = "coco_order_confirm"

// The buttons in order; their payloads are the order engine's replies.
var confirmButtons = []struct{ text, payload string }{
	{"تأكيد الطلب", "confirm"}, {"تعديل الطلب", "change"}, {"إلغاء الطلب", "cancel"},
}

const confirmBody = "مرحبًا {{1}}، وصل طلبك رقم {{2}} من {{3}} بإجمالي {{4}}. يرجى اختيار تأكيد الطلب أو تعديله أو إلغاؤه من الأزرار."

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

// quickLinked answers whether the store's number is linked the quick way (Koko Done).
func quickLinked(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (bool, error) {
	var state string
	err := tx.QueryRow(ctx, `SELECT state FROM whatsapp_links WHERE tenant_id = $1`, tid).Scan(&state)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return state == "connected", err
}

// templateState reads the template's status from Meta ("" when it does not exist there).
func templateState(ctx context.Context, token, waba string) (status, reason string, err error) {
	var res struct {
		Data []struct {
			Status string `json:"status"`
			Reason string `json:"rejected_reason"`
		} `json:"data"`
	}
	err = graph(ctx, http.MethodGet, "/"+url.PathEscape(waba)+"/message_templates", url.Values{
		"access_token": {token}, "name": {ConfirmTemplate}, "fields": {"status,rejected_reason"},
	}, nil, &res)
	if err != nil || len(res.Data) == 0 {
		return "", "", err
	}
	r := res.Data[0].Reason
	if r == "NONE" {
		r = ""
	}
	return res.Data[0].Status, r, nil
}

func createTemplate(ctx context.Context, token, waba string) error {
	buttons := make([]map[string]string, 0, len(confirmButtons))
	for _, b := range confirmButtons {
		buttons = append(buttons, map[string]string{"type": "QUICK_REPLY", "text": b.text})
	}
	return graph(ctx, http.MethodPost, "/"+url.PathEscape(waba)+"/message_templates", url.Values{"access_token": {token}}, map[string]any{
		"name": ConfirmTemplate, "language": "ar", "category": "UTILITY",
		"components": []map[string]any{
			{"type": "BODY", "text": confirmBody, "example": map[string]any{"body_text": [][]string{{"أحمد", "OR-10001", "متجر المثال", "450 ج.م"}}}},
			{"type": "BUTTONS", "buttons": buttons},
		},
	}, nil)
}

// confirmState answers the store's official numbers, the one used for confirmations and its
// template status, read again from Meta while Meta has not decided.
func (h *Handler) confirmState(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	view := confirmView{Channels: []confirmChannel{}}
	var waba string
	err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id::text, name, confirmations, template_status, template_reason, waba_id FROM meta_channels
			WHERE tenant_id = $1 AND kind = 'whatsapp' AND status = 'connected' ORDER BY connected_at`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var c confirmChannel
			var on bool
			var status, reason, wb string
			if err := rows.Scan(&c.ID, &c.Name, &on, &status, &reason, &wb); err != nil {
				return err
			}
			view.Channels = append(view.Channels, c)
			if on {
				view.ChannelID, view.TemplateStatus, view.TemplateReason, waba = c.ID, status, reason, wb
			}
		}
		if err := rows.Err(); err != nil {
			return err
		}
		view.QuickLinked, err = quickLinked(ctx, tx, tid)
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	if view.ChannelID != "" && view.TemplateStatus != "APPROVED" && view.TemplateStatus != "REJECTED" && waba != "" && h.cfg.SystemToken != "" {
		if status, reason, err := templateState(ctx, h.cfg.SystemToken, waba); err == nil && status != "" {
			view.TemplateStatus, view.TemplateReason = status, reason
			_ = db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
				_, err := tx.Exec(ctx, `UPDATE meta_channels SET template_status = $2, template_reason = $3 WHERE tenant_id = $1 AND confirmations`, tid, status, reason)
				return err
			})
		}
	}
	httpx.JSON(w, http.StatusOK, view)
}

// useForConfirmations makes one official number send the confirmations: the quick link must be
// removed first; the template is created on its account when it is not there yet.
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
	var waba string
	var linked bool
	err = db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT waba_id FROM meta_channels WHERE tenant_id = $1 AND id = $2 AND kind = 'whatsapp' AND status = 'connected'`, tid, cid).Scan(&waba); err != nil {
			return err
		}
		linked, err = quickLinked(ctx, tx, tid)
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "الرقم غير مربوط بالربط المعتمد.", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	if linked {
		httpx.Error(w, http.StatusConflict, "quick_linked", "ألغِ الربط السريع لواتساب أولًا، ثم استخدم الربط المعتمد.", nil)
		return
	}
	if waba == "" {
		httpx.Error(w, http.StatusConflict, "reconnect", "أعد ربط الرقم من الرسائل > القنوات ليُستخدم في التأكيد.", nil)
		return
	}
	if h.cfg.SystemToken == "" {
		httpx.Error(w, http.StatusServiceUnavailable, "not_ready", "الربط المعتمد غير متاح حاليًا.", nil)
		return
	}
	status, reason, err := templateState(ctx, h.cfg.SystemToken, waba)
	if err == nil && status == "" {
		if err = createTemplate(ctx, h.cfg.SystemToken, waba); err == nil {
			status, reason, err = templateState(ctx, h.cfg.SystemToken, waba)
			if status == "" {
				status = "PENDING"
			}
		}
	}
	if err != nil {
		httpx.Error(w, http.StatusBadGateway, "meta_error", "تعذّر تجهيز رسالة التأكيد في Meta. حاول مرة أخرى.", nil)
		return
	}
	err = db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE meta_channels SET confirmations = false WHERE tenant_id = $1 AND id <> $2 AND confirmations`, tid, cid); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE meta_channels SET confirmations = true, template_status = $3, template_reason = $4 WHERE tenant_id = $1 AND id = $2`, tid, cid, status, reason)
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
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

// confirmRoutes are mounted with the owner's routes.
func (h *Handler) confirmRoutes(r chi.Router) {
	r.Get("/meta/whatsapp/confirmations", h.confirmState)
	r.Put("/meta/whatsapp/confirmations", h.useForConfirmations)
	r.Delete("/meta/whatsapp/confirmations", h.stopConfirmations)
}

// SendOutbox sends one outbox message of the store through its official confirmations number:
// a confirmation request as the approved template (the order's details filled in), anything else
// as text, which Meta takes only inside the 24 hours after the customer's last message (the
// answer after a reply). The WhatsApp worker calls it in place of Koko Done.
func (s *Sender) SendOutbox(ctx context.Context, tid uuid.UUID, kind, orderID, phone, text string) error {
	if s.systemToken == "" {
		return errors.New("الربط المعتمد غير متاح حاليًا")
	}
	var phoneID, status string
	var name, number, store string
	var total int64
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT external_id, template_status FROM meta_channels WHERE tenant_id = $1 AND confirmations AND status = 'connected'`, tid).
			Scan(&phoneID, &status); err != nil {
			return err
		}
		if kind != "confirmation" || orderID == "" {
			return nil
		}
		return tx.QueryRow(ctx, `SELECT o.customer_name, o.order_number, o.total_piasters, t.name FROM orders o JOIN tenants t ON t.id = o.tenant_id
			WHERE o.tenant_id = $1 AND o.id::text = $2`, tid, orderID).Scan(&name, &number, &total, &store)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return errors.New("رقم الربط المعتمد غير متاح")
	}
	if err != nil {
		return err
	}
	body := map[string]any{"messaging_product": "whatsapp", "to": phone}
	if kind == "confirmation" && orderID != "" {
		if status != "APPROVED" {
			return errors.New("رسالة التأكيد لم توافق عليها Meta بعد")
		}
		params := []map[string]string{}
		for _, v := range []string{name, number, store, money.Piasters(total).Format()} {
			params = append(params, map[string]string{"type": "text", "text": strings.TrimSpace(v)})
		}
		components := []map[string]any{{"type": "body", "parameters": params}}
		for i, b := range confirmButtons {
			components = append(components, map[string]any{"type": "button", "sub_type": "quick_reply", "index": fmt.Sprint(i),
				"parameters": []map[string]string{{"type": "payload", "payload": b.payload}}})
		}
		body["type"], body["template"] = "template", map[string]any{"name": ConfirmTemplate, "language": map[string]string{"code": "ar"}, "components": components}
	} else {
		body["type"], body["text"] = "text", map[string]string{"body": text}
	}
	return graph(ctx, http.MethodPost, "/"+url.PathEscape(phoneID)+"/messages", url.Values{"access_token": {s.systemToken}}, body, nil)
}
