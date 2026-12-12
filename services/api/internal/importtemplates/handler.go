// Package importtemplates keeps the column mappings merchants save for their import files
// (flexible import plan, phase 3), so a known file shape is read at once by anyone in the store.
package importtemplates

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

var errTooMany = errors.New("too many import templates")

type Handler struct{ pool *pgxpool.Pool }

func NewHandler(pool *pgxpool.Pool) *Handler { return &Handler{pool: pool} }

func (h *Handler) Routes(r chi.Router) {
	r.Get("/import-templates", h.get)
	r.Put("/import-templates", h.put)
}

type template struct {
	Target      string            `json:"target"`
	Fingerprint string            `json:"fingerprint"`
	Name        string            `json:"name"`
	Mapping     map[string]string `json:"mapping"`
}

// get returns the saved mapping of one file shape for one import (404 when none).
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	target, fp := r.URL.Query().Get("target"), r.URL.Query().Get("fingerprint")
	var t template
	var raw []byte
	err := db.WithTenantTx(r.Context(), h.pool, auth.TenantID(r), func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `SELECT target, fingerprint, name, mapping FROM import_templates WHERE tenant_id = $1 AND target = $2 AND fingerprint = $3`,
			auth.TenantID(r), target, fp).Scan(&t.Target, &t.Fingerprint, &t.Name, &raw)
	})
	if err == pgx.ErrNoRows {
		httpx.Error(w, http.StatusNotFound, "not_found", "لا يوجد ربط محفوظ لهذا الملف.", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	_ = json.Unmarshal(raw, &t.Mapping)
	httpx.JSON(w, http.StatusOK, map[string]any{"data": t})
}

// validTemplate bounds what one saved mapping may hold, so a script cannot fill the store's
// templates with junk rows and giant mappings.
func validTemplate(t template) bool {
	if strings.TrimSpace(t.Target) == "" || len([]rune(t.Target)) > 64 ||
		strings.TrimSpace(t.Fingerprint) == "" || len([]rune(t.Fingerprint)) > 256 ||
		len([]rune(t.Name)) > 200 || len(t.Mapping) == 0 || len(t.Mapping) > 100 {
		return false
	}
	for k, v := range t.Mapping {
		if len([]rune(k)) > 200 || len([]rune(v)) > 200 {
			return false
		}
	}
	return true
}

// maxTemplates caps one store's saved mappings.
const maxTemplates = 200

// put saves (or replaces) the mapping of one file shape.
func (h *Handler) put(w http.ResponseWriter, r *http.Request) {
	var t template
	if err := httpx.DecodeJSON(r, &t, 32<<10); err != nil || !validTemplate(t) {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الربط غير صالحة.", nil)
		return
	}
	raw, _ := json.Marshal(t.Mapping)
	err := db.WithTenantTx(r.Context(), h.pool, auth.TenantID(r), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `SELECT pg_advisory_xact_lock(hashtext('import-templates:' || $1::text))`, auth.TenantID(r)); err != nil {
			return err
		}
		var n int
		var exists bool
		if err := tx.QueryRow(r.Context(), `SELECT COUNT(*), EXISTS (SELECT 1 FROM import_templates
			WHERE tenant_id = $1 AND target = $2 AND fingerprint = $3) FROM import_templates WHERE tenant_id = $1`,
			auth.TenantID(r), t.Target, t.Fingerprint).Scan(&n, &exists); err != nil {
			return err
		}
		if !exists && n >= maxTemplates {
			return errTooMany
		}
		_, err := tx.Exec(r.Context(), `INSERT INTO import_templates (tenant_id, target, fingerprint, name, mapping, updated_at) VALUES ($1, $2, $3, $4, $5, NOW())
			ON CONFLICT (tenant_id, target, fingerprint) DO UPDATE SET name = EXCLUDED.name, mapping = EXCLUDED.mapping, updated_at = NOW()`,
			auth.TenantID(r), t.Target, t.Fingerprint, t.Name, raw)
		return err
	})
	if err == errTooMany {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "وصل المتجر إلى الحد الأقصى لروابط الاستيراد المحفوظة (200).", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
