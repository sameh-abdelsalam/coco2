package metachannels

import (
	"context"
	"net/http"
	"net/url"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/httpx"
)

// The merchant writes a message in their own words (WhatsApp messages page): saving sends it to Meta
// for review as new templates and removes the older wording's templates; deleting goes back to the
// fixed text. Which messages use the merchant's wording is a setting (wa_messages.own).

type ownWording struct {
	Key, Body string
	Version   int
}

func loadOwn(ctx context.Context, pool *pgxpool.Pool, tid uuid.UUID) ([]ownWording, error) {
	var out []ownWording
	err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT key, body, version FROM wa_own_templates WHERE tenant_id = $1`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var o ownWording
			if err := rows.Scan(&o.Key, &o.Body, &o.Version); err != nil {
				return err
			}
			out = append(out, o)
		}
		return rows.Err()
	})
	return out, err
}

// dropOwnOnMeta deletes a key's older wordings on Meta and their reviews here (keep: the name prefix
// of the version kept, "" for none). Meta refusing a delete leaves an unused template, nothing more.
func (h *Handler) dropOwnOnMeta(ctx context.Context, tid uuid.UUID, waba, key, keep string) error {
	var names []string
	err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `DELETE FROM wa_templates WHERE tenant_id = $1 AND waba_id = $2 AND starts_with(name, $3)
				AND ($4 = '' OR NOT (name = $4 OR starts_with(name, $4 || '_'))) RETURNING name`, tid, waba, ownPrefix(key), keep)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var n string
			if err := rows.Scan(&n); err != nil {
				return err
			}
			names = append(names, n)
		}
		return rows.Err()
	})
	if err != nil {
		return err
	}
	for _, n := range names {
		_ = graph(ctx, http.MethodDelete, "/"+url.PathEscape(waba)+"/message_templates", url.Values{"access_token": {h.cfg.SystemToken}, "name": {n}}, nil, nil)
	}
	return nil
}

// saveOwn stores the wording as a new version and sends it to Meta for review.
func (h *Handler) saveOwn(w http.ResponseWriter, r *http.Request) {
	ctx, tid, key := r.Context(), auth.TenantID(r), chi.URLParam(r, "key")
	var in struct {
		Body string `json:"body"`
	}
	if err := httpx.DecodeJSON(r, &in, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "طلب غير صالح.", nil)
		return
	}
	in.Body = strings.TrimSpace(strings.ReplaceAll(in.Body, "\r\n", "\n"))
	if msg := ValidateOwn(key, in.Body); msg != "" {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", msg, map[string]string{"body": msg})
		return
	}
	waba, _, err := h.templateAccount(ctx, tid)
	if err != nil {
		httpx.Internal(w)
		return
	}
	if waba == "" || h.cfg.SystemToken == "" || h.cfg.LinkBase == "" {
		httpx.Error(w, http.StatusConflict, "not_connected", "اربط رقم واتساب للتأكيد أولًا.", nil)
		return
	}
	var version int
	if err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `INSERT INTO wa_own_templates (tenant_id, key, body) VALUES ($1, $2, $3)
				ON CONFLICT (tenant_id, key) DO UPDATE SET body = EXCLUDED.body, version = wa_own_templates.version + 1, updated_at = NOW()
				RETURNING version`, tid, key, in.Body).Scan(&version)
	}); err != nil {
		httpx.Internal(w)
		return
	}
	copies := ownCopies(key, in.Body, version)
	_ = h.dropOwnOnMeta(ctx, tid, waba, key, strings.TrimSuffix(copies[0].Name, "_1"))
	var failed error
	for _, c := range copies {
		if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(waba)+"/message_templates", url.Values{"access_token": {h.cfg.SystemToken}}, c.CreateBody(h.cfg.LinkBase), nil); err != nil && failed == nil {
			failed = err
		}
	}
	_ = syncTemplates(ctx, h.pool, h.cfg.SystemToken, tid, waba)
	if failed != nil {
		httpx.Error(w, http.StatusBadGateway, "meta_error", "حُفظت الرسالة، لكن تعذّر إرسالها كاملة إلى Meta. استخدم «إرسال الرسائل الناقصة» بعد قليل.", nil)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// deleteOwn removes the wording; the message goes back to the fixed text.
func (h *Handler) deleteOwn(w http.ResponseWriter, r *http.Request) {
	ctx, tid, key := r.Context(), auth.TenantID(r), chi.URLParam(r, "key")
	if err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `DELETE FROM wa_own_templates WHERE tenant_id = $1 AND key = $2`, tid, key)
		return err
	}); err != nil {
		httpx.Internal(w)
		return
	}
	if waba, _, err := h.templateAccount(ctx, tid); err == nil && waba != "" && h.cfg.SystemToken != "" {
		_ = h.dropOwnOnMeta(ctx, tid, waba, key, "")
	}
	w.WriteHeader(http.StatusNoContent)
}
