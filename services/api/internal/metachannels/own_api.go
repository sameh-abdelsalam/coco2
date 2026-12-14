package metachannels

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// The merchant writes a message in their own words (WhatsApp messages page): saving sends it to Meta
// for review as new templates and removes the older wording's templates; deleting goes back to the
// fixed text once Meta approves it; deleting it goes back to the fixed text.

type ownWording struct {
	Key, Body string
	Version   int
}

func loadOwn(ctx context.Context, pool *pgxpool.Pool, tid uuid.UUID) ([]ownWording, error) {
	var out []ownWording
	err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT key, body, version FROM wa_own_templates WHERE tenant_id = $1 AND body <> ''`, tid)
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
// of the version kept, "" for none; prev: the previous version's names, deleted even if never read
// back). Meta refusing a delete leaves an unused template, nothing more.
func (h *Handler) dropOwnOnMeta(ctx context.Context, tid uuid.UUID, waba, key, keep string, prev []string) error {
	names := append([]string{}, prev...)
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
	seen := map[string]bool{}
	for _, n := range names {
		if seen[n] {
			continue
		}
		seen[n] = true
		_ = graph(ctx, http.MethodDelete, "/"+url.PathEscape(waba)+"/message_templates", url.Values{"access_token": {h.cfg.SystemToken}, "name": {n}}, nil, nil)
	}
	return nil
}

// ownSavesPerHour: wordings a store may send to Meta in an hour.
const ownSavesPerHour = 5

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
	// The previous wording: an unchanged one is not sent again (Meta allows about 100 new templates an
	// hour per account).
	var prevBody string
	var prevVersion, version int
	if err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `SELECT body, version FROM wa_own_templates WHERE tenant_id = $1 AND key = $2`, tid, key).Scan(&prevBody, &prevVersion)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	}); err != nil {
		httpx.Internal(w)
		return
	}
	if prevBody == in.Body {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	// Meta allows about 100 new templates an hour per account, so a store sends at most
	// ownSavesPerHour wordings an hour and the fixed set still fits.
	if !h.ownSaveAllowed(ctx, tid) {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "عُدّلت رسائل كثيرة خلال الساعة الأخيرة. حاول مرة أخرى بعد ساعة.", nil)
		return
	}
	if err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `INSERT INTO wa_own_templates (tenant_id, key, body) VALUES ($1, $2, $3)
				ON CONFLICT (tenant_id, key) DO UPDATE SET body = EXCLUDED.body, version = wa_own_templates.version + 1, updated_at = NOW()
				RETURNING version`, tid, key, in.Body).Scan(&version)
	}); err != nil {
		httpx.Internal(w)
		return
	}
	copies := ownCopies(key, in.Body, version)
	// The new wording is created before the old one is dropped: dropping first and then
	// failing to create left the store with neither wording on Meta.
	var failed error
	for _, c := range copies {
		if err := graph(ctx, http.MethodPost, "/"+url.PathEscape(waba)+"/message_templates", url.Values{"access_token": {h.cfg.SystemToken}}, c.CreateBody(h.cfg.LinkBase), nil); err != nil && failed == nil {
			failed = err
		}
	}
	if failed == nil {
		_ = h.dropOwnOnMeta(ctx, tid, waba, key, copies[0].Name, ownNames(key, prevBody, prevVersion))
	}
	_ = syncTemplates(ctx, h.pool, h.cfg.SystemToken, tid, waba)
	if failed != nil {
		httpx.Error(w, http.StatusBadGateway, "meta_error", "حُفظت الرسالة، لكن تعذّر إرسالها إلى Meta. استخدم «إرسال إلى Meta للمراجعة» تحت الرسالة بعد قليل.", nil)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// deleteOwn removes the wording; the message goes back to the fixed text. The row stays with an empty
// body and its version, so the next wording gets a new name (Meta blocks a deleted name for weeks).
func (h *Handler) deleteOwn(w http.ResponseWriter, r *http.Request) {
	ctx, tid, key := r.Context(), auth.TenantID(r), chi.URLParam(r, "key")
	var body string
	var version int
	if err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `WITH old AS (SELECT body FROM wa_own_templates WHERE tenant_id = $1 AND key = $2)
				UPDATE wa_own_templates SET body = '', updated_at = NOW() WHERE tenant_id = $1 AND key = $2
				RETURNING (SELECT body FROM old), version`, tid, key).Scan(&body, &version)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	}); err != nil {
		httpx.Internal(w)
		return
	}
	if waba, _, err := h.templateAccount(ctx, tid); err == nil && waba != "" && h.cfg.SystemToken != "" {
		_ = h.dropOwnOnMeta(ctx, tid, waba, key, "", ownNames(key, body, version))
	}
	w.WriteHeader(http.StatusNoContent)
}

// ownNames are the Meta names of a wording ("" body: none).
func ownNames(key, body string, version int) []string {
	if body == "" {
		return nil
	}
	var out []string
	for _, c := range ownCopies(key, body, version) {
		out = append(out, c.Name)
	}
	return out
}

// ownSaveAllowed counts one wording save of the store; a limiter error lets it through.
func (h *Handler) ownSaveAllowed(ctx context.Context, tid uuid.UUID) bool {
	if h.limit == nil {
		return true
	}
	ok, _, _, err := h.limit.Allow(ctx, "wa:own:"+tid.String(), ownSavesPerHour, time.Hour)
	return err != nil || ok
}
