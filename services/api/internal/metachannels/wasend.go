package metachannels

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/notify"
)

// Sending a queued message as one of the fixed templates (templates.go), or as plain text when the
// customer wrote within the last 24 hours (free, and the store allows it), and keeping Meta's review
// of each template (wa_templates). Meta is asked again only about templates not approved yet.

// OutboxData is what the order engine writes on a queued message (whatsapp_outbox.data).
type OutboxData struct {
	Key    string            `json:"key"`
	Values map[string]string `json:"values"`
}

// freeWindow: Meta lets a business write freely within 24 hours of the customer's last message.
const freeWindow = 24 * time.Hour

func (s *Sender) sendTemplate(ctx context.Context, tid uuid.UUID, phone string, raw []byte) error {
	if s.systemToken == "" {
		return &sendError{reason: "الربط المعتمد غير متاح حاليًا"}
	}
	var d OutboxData
	if err := json.Unmarshal(raw, &d); err != nil {
		return err
	}
	c, ok := FindCopy(d.Key)
	if !ok {
		return &sendError{reason: "رسالة واتساب غير معروفة: " + d.Key}
	}
	var phoneID, waba, status, reason string
	var free, fresh bool
	var own TplCopy // the merchant's wording; replaces the fixed text once Meta approved it
	var ownStatus string
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var channel string
		if err := tx.QueryRow(ctx, `SELECT id::text, external_id, waba_id FROM meta_channels WHERE tenant_id = $1 AND confirmations AND status = 'connected'`, tid).
			Scan(&channel, &phoneID, &waba); err != nil {
			return err
		}
		// Free text inside the customer's 24 hours, when the store allows it (on unless turned off).
		if err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT (wa_messages->>'freeText')::boolean FROM store_settings WHERE tenant_id = $1), true)
				AND EXISTS (SELECT 1 FROM conversations WHERE tenant_id = $1 AND channel_id = $2::uuid AND contact_external_id = $3 AND last_customer_message_at > $4)`,
			tid, channel, phone, time.Now().Add(-freeWindow)).Scan(&free); err != nil {
			return err
		}
		// fresh: Meta was asked about this account's templates within recheckEvery, so not again.
		err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT status || '|' || reason FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2 AND name = $3), '|'),
				EXISTS (SELECT 1 FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2 AND checked_at > $4)`,
			tid, waba, c.Name, time.Now().Add(-recheckEvery)).Scan(&status, &fresh)
		status, reason, _ = strings.Cut(status, "|")
		if err != nil {
			return err
		}
		// The merchant's own wording, sent instead of the fixed text once Meta approves it (owner 2026-12-10).
		var text string
		var version int
		err = tx.QueryRow(ctx, `SELECT body, version FROM wa_own_templates WHERE tenant_id = $1 AND key = $2 AND body <> ''`, tid, d.Key).Scan(&text, &version)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		own, _ = ownCopy(d.Key, text, version)
		return tx.QueryRow(ctx, `SELECT COALESCE((SELECT status FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2 AND name = $3), '')`,
			tid, waba, own.Name).Scan(&ownStatus)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return &sendError{reason: "رقم واتساب الرسمي للتأكيد غير مربوط"}
	}
	if err != nil {
		return err
	}
	body := map[string]any{"messaging_product": "whatsapp", "to": phone}
	text := c // free text needs no review: the merchant's wording goes as soon as it is written
	if own.Name != "" {
		text = own
	}
	// Inside the customer's 24 hours a marketing message goes free as an interactive message with the
	// same text and its link button (utility templates cost nothing there already, so they stay).
	// Only when the link is its one button: a cta_url message cannot carry the cancel or
	// copy-code buttons, and dropping them silently took the customer's way out (and the code).
	if free && c.Category == CatMarketing && d.Values["url"] != "" && len(c.Buttons) == 1 && c.Buttons[0].Kind == BtnURL {
		btn := ""
		for _, b := range c.Buttons {
			if b.Kind == BtnURL {
				btn = b.Text
			}
		}
		body["type"], body["interactive"] = "interactive", map[string]any{
			"type":   "cta_url",
			"body":   map[string]string{"text": text.FillText(d.Values)},
			"action": map[string]any{"name": "cta_url", "parameters": map[string]string{"display_text": btn, "url": d.Values["url"]}},
		}
		return graph(ctx, http.MethodPost, "/"+url.PathEscape(phoneID)+"/messages", url.Values{"access_token": {s.systemToken}}, body, nil)
	}
	if (status != "APPROVED" || (own.Name != "" && ownStatus != "APPROVED")) && !fresh {
		if err := s.syncTemplates(ctx, tid, waba); err != nil {
			return err
		}
		_ = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
			if own.Name != "" {
				_ = tx.QueryRow(ctx, `SELECT status FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2 AND name = $3`, tid, waba, own.Name).Scan(&ownStatus)
			}
			return tx.QueryRow(ctx, `SELECT status, reason FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2 AND name = $3`, tid, waba, c.Name).Scan(&status, &reason)
		})
	}
	if own.Name != "" && ownStatus == "APPROVED" {
		c, status = own, ownStatus
	}
	if status != "APPROVED" {
		return templateNotReady(c.Name, status, reason)
	}
	comps, err := c.SendComponents(d.Values)
	if err != nil {
		return &sendError{reason: err.Error()}
	}
	body["type"], body["template"] = "template", map[string]any{"name": c.Name, "language": map[string]string{"code": "ar"}, "components": comps}
	return graph(ctx, http.MethodPost, "/"+url.PathEscape(phoneID)+"/messages", url.Values{"access_token": {s.systemToken}}, body, nil)
}

// templateNotReady is the reason the order shows under «يحتاج إجراء». A refused or paused template
// is final; one Meta is still reviewing (or not created yet) is tried again, as approval takes minutes.
func templateNotReady(name, status, reason string) error {
	final := func(r string) error { return &sendError{reason: r} }
	later := func(r string) error { return &sendError{reason: r, retry: true} }
	switch status {
	case "REJECTED":
		if reason != "" {
			return final(fmt.Sprintf("رفضت Meta الرسالة %s: %s", name, reasonText(reason)))
		}
		return final(fmt.Sprintf("رفضت Meta الرسالة %s", name))
	case "PAUSED", "DISABLED":
		return final(fmt.Sprintf("أوقفت Meta الرسالة %s بسبب تقييم العملاء", name))
	case "":
		return later(fmt.Sprintf("الرسالة %s غير موجودة على حساب واتساب بعد", name))
	}
	return later(fmt.Sprintf("الرسالة %s تنتظر موافقة Meta", name))
}

// syncTemplates reads every template's review from Meta into wa_templates (one paged list call).
func (s *Sender) syncTemplates(ctx context.Context, tid uuid.UUID, waba string) error {
	return syncTemplates(ctx, s.pool, s.systemToken, tid, waba)
}

func syncTemplates(ctx context.Context, pool *pgxpool.Pool, token string, tid uuid.UUID, waba string) error {
	type tpl struct {
		Name   string `json:"name"`
		Status string `json:"status"`
		Reason string `json:"rejected_reason"`
	}
	var all []tpl
	complete := false
	after := ""
	for page := 0; page < 10; page++ {
		var res struct {
			Data   []tpl `json:"data"`
			Paging struct {
				Cursors struct {
					After string `json:"after"`
				} `json:"cursors"`
				Next string `json:"next"`
			} `json:"paging"`
		}
		q := url.Values{"access_token": {token}, "fields": {"name,status,rejected_reason"}, "limit": {"100"}}
		if after != "" {
			q.Set("after", after)
		}
		if err := graph(ctx, http.MethodGet, "/"+url.PathEscape(waba)+"/message_templates", q, nil, &res); err != nil {
			return err
		}
		all = append(all, res.Data...)
		if res.Paging.Next == "" {
			complete = true
			break
		}
		after = res.Paging.Cursors.After
	}
	return db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		for _, t := range all {
			if !strings.HasPrefix(t.Name, "coco_") {
				continue
			}
			r := t.Reason
			if r == "NONE" {
				r = ""
			}
			var old string
			if err := tx.QueryRow(ctx, `WITH old AS (SELECT status FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2 AND name = $3)
			INSERT INTO wa_templates (tenant_id, waba_id, name, status, reason, checked_at) VALUES ($1, $2, $3, $4, $5, NOW())
			ON CONFLICT (tenant_id, waba_id, name) DO UPDATE SET status = EXCLUDED.status, reason = EXCLUDED.reason, checked_at = NOW()
			RETURNING COALESCE((SELECT status FROM old), '')`,
				tid, waba, t.Name, t.Status, r).Scan(&old); err != nil {
				return err
			}
			// A template Meta just refused or paused stops those messages: the merchant hears it once.
			if old != t.Status && (t.Status == "REJECTED" || t.Status == "PAUSED" || t.Status == "DISABLED") {
				title := "أوقفت Meta رسالة «" + messageTitle(t.Name) + "»"
				if t.Status == "REJECTED" {
					title = "رفضت Meta رسالة «" + messageTitle(t.Name) + "»"
				}
				body := "لن تُرسل هذه الرسالة حتى تُعتمد."
				if strings.HasPrefix(t.Name, "coco_m_") {
					body = "هذا القالب المخصص للمتجر، ويُرسل القالب الأساسي بدلًا منه."
				}
				if why := reasonText(r); why != "" {
					body = "السبب: " + why + ". " + body
				}
				if err := notify.AddInTx(ctx, tx, tid, notify.KindChannel, title, body, "/confirmation/templates", ""); err != nil {
					return err
				}
			}
		}
		if complete {
			// A template deleted on Meta (by the merchant, or Meta itself) must not stay
			// "approved" here for ever: sends kept failing on it and ensure never recreated
			// it, because the row said it existed. Gone from the full list = gone.
			names := make([]string, 0, len(all))
			for _, t := range all {
				names = append(names, t.Name)
			}
			if _, err := tx.Exec(ctx, `DELETE FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2 AND name LIKE 'coco\_%' AND NOT (name = ANY($3))`,
				tid, waba, names); err != nil {
				return err
			}
		}
		return nil
	})
}

// messageTitle is the Arabic name of the message a template belongs to (coco_<key> or the
// merchant's coco_m_<key>_v<n>); the template name when unknown.
func messageTitle(name string) string {
	key := strings.TrimPrefix(name, "coco_")
	if own, ok := strings.CutPrefix(key, "m_"); ok {
		if i := strings.LastIndex(own, "_v"); i > 0 {
			key = own[:i]
		}
	}
	if d, ok := baseDef(key); ok {
		return d.Title
	}
	return name
}

// reasonText says Meta's refusal reason in Arabic; an unknown code is shown as Meta sent it.
func reasonText(code string) string {
	switch code {
	case "":
		return ""
	case "INVALID_FORMAT":
		return "صيغة الرسالة غير مقبولة"
	case "TAG_CONTENT_MISMATCH", "INCORRECT_CATEGORY":
		return "نص الرسالة لا يناسب نوعها"
	case "PROMOTIONAL":
		return "تعدّها Meta رسالة تسويق"
	case "ABUSIVE_CONTENT", "SCAM":
		return "تعدّ Meta النص مخالفًا لسياساتها"
	}
	return code
}

// ensureTemplates creates on the account every fixed template it does not have yet (only the copies
// of one message when only names its key), then reads their reviews. Meta allows 100 new templates
// an hour per account.
func ensureTemplates(ctx context.Context, h *Handler, tid uuid.UUID, waba, only string) error {
	token, base := h.cfg.SystemToken, h.cfg.LinkBase
	if token == "" || base == "" {
		return nil
	}
	if err := syncTemplates(ctx, h.pool, token, tid, waba); err != nil {
		return err
	}
	have := map[string]bool{}
	if err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT name FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2`, tid, waba)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var n string
			if err := rows.Scan(&n); err != nil {
				return err
			}
			have[n] = true
		}
		return rows.Err()
	}); err != nil {
		return err
	}
	var firstErr error
	create := func(key, name string, body map[string]any) {
		if have[name] || (only != "" && key != only) {
			return
		}
		if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(waba)+"/message_templates", url.Values{"access_token": {token}}, body, nil); err != nil && firstErr == nil {
			firstErr = fmt.Errorf("%s: %w", name, err)
		}
	}
	for _, c := range Copies() {
		create(c.Key, c.Name, c.CreateBody(base))
	}
	owns, err := loadOwn(ctx, h.pool, tid)
	if err != nil {
		return err
	}
	for _, o := range owns {
		for _, c := range ownCopies(o.Key, o.Body, o.Version) {
			create(o.Key, c.Name, c.CreateBody(base))
		}
	}
	if err := syncTemplates(ctx, h.pool, token, tid, waba); err != nil && firstErr == nil {
		firstErr = err
	}
	return firstErr
}
