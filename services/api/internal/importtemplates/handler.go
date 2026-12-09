// Package importtemplates keeps the column mappings merchants save for their import files
// (flexible import plan, phase 3), so a known file shape is read at once by anyone in the store.
package importtemplates

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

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

// put saves (or replaces) the mapping of one file shape.
func (h *Handler) put(w http.ResponseWriter, r *http.Request) {
	var t template
	if err := httpx.DecodeJSON(r, &t, 32<<10); err != nil || strings.TrimSpace(t.Target) == "" || strings.TrimSpace(t.Fingerprint) == "" || len(t.Mapping) == 0 {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الربط غير صالحة.", nil)
		return
	}
	raw, _ := json.Marshal(t.Mapping)
	err := db.WithTenantTx(r.Context(), h.pool, auth.TenantID(r), func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `INSERT INTO import_templates (tenant_id, target, fingerprint, name, mapping, updated_at) VALUES ($1, $2, $3, $4, $5, NOW())
			ON CONFLICT (tenant_id, target, fingerprint) DO UPDATE SET name = EXCLUDED.name, mapping = EXCLUDED.mapping, updated_at = NOW()`,
			auth.TenantID(r), t.Target, t.Fingerprint, t.Name, raw)
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
