package carriers

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/httpx"
	"koko/services/api/internal/platform/money"
)

// Handler serves the shipping-company connections (owner only: they hold the store's accounts).
type Handler struct {
	pool      *pgxpool.Pool
	reg       *Registry
	store     *Store
	orders    OrderSource
	publicURL string
	appSecret string
}

func NewHandler(pool *pgxpool.Pool, reg *Registry, store *Store) *Handler {
	return &Handler{pool: pool, reg: reg, store: store}
}

func (h *Handler) Routes(r chi.Router) {
	r.Get("/carriers", h.list)
	r.Post("/carriers/{id}/connect", h.connect)
	r.Delete("/carriers/{id}/connect", h.disconnect)
	r.Post("/carriers/{id}/statement", h.statement)
}

type carrierView struct {
	ID           string       `json:"id"`
	Name         string       `json:"name"`
	Capabilities Capabilities `json:"capabilities"`
	Connections  []Connection `json:"connections"`
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	conns, err := h.store.List(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	out := []carrierView{}
	for _, c := range h.reg.All() {
		v := carrierView{ID: c.ID(), Name: c.Name(), Capabilities: c.Capabilities(), Connections: []Connection{}}
		for _, cn := range conns {
			if cn.Carrier == c.ID() {
				v.Connections = append(v.Connections, cn)
			}
		}
		out = append(out, v)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

func envOf(s string) (string, bool) {
	if s == "" {
		return "prod", true
	}
	return s, s == "test" || s == "prod"
}

// connect runs the company's health check with the given values and keeps them only if it passes.
func (h *Handler) connect(w http.ResponseWriter, r *http.Request) {
	c, ok := h.reg.Get(chi.URLParam(r, "id"))
	if !ok {
		httpx.Error(w, http.StatusNotFound, "not_found", "شركة الشحن غير متاحة للربط.", nil)
		return
	}
	var req struct {
		Environment string      `json:"environment"`
		Credentials Credentials `json:"credentials"`
	}
	if err := httpx.DecodeJSON(r, &req, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	env, okEnv := envOf(req.Environment)
	if !okEnv {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "اختر بيئة التجربة أو التشغيل.", nil)
		return
	}
	fields := map[string]string{}
	for _, f := range c.Capabilities().CredentialField {
		if req.Credentials[f.Key] == "" {
			fields[f.Key] = "اكتب " + f.Label + "."
		}
	}
	if len(fields) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "أكمل بيانات الربط.", fields)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	if err := c.Check(ctx, req.Credentials, env); err != nil {
		// The values are never logged, only that the check failed.
		slog.Info("carrier check failed", "carrier", c.ID(), "env", env, "reconnect", errors.Is(err, ErrReconnect))
		httpx.Error(w, http.StatusUnprocessableEntity, "check_failed", "رفضت الشركة بيانات الربط. راجعها من لوحة الشركة وحاول مرة أخرى.", nil)
		return
	}
	if err := h.store.Save(r.Context(), auth.TenantID(r), c.ID(), env, req.Credentials); err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": Connection{Carrier: c.ID(), Environment: env, Status: "ok"}})
}

func (h *Handler) disconnect(w http.ResponseWriter, r *http.Request) {
	env, ok := envOf(r.URL.Query().Get("environment"))
	if !ok {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "بيئة غير صحيحة.", nil)
		return
	}
	if err := h.store.Disconnect(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), env); err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// statement imports a company's remittance statement (CSV) and settles the matching shipments.
func (h *Handler) statement(w http.ResponseWriter, r *http.Request) {
	carrier := chi.URLParam(r, "id")
	r.Body = http.MaxBytesReader(w, r.Body, 5<<20)
	lines, err := ParseStatementCSV(r.Body)
	if err != nil {
		httpx.Error(w, http.StatusUnprocessableEntity, "bad_file", err.Error(), nil)
		return
	}
	tid := auth.TenantID(r)
	var matched []Match
	var unknown []StatementLine
	err = db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		open, ids, err := openReceivables(r.Context(), tx, tid, carrier)
		if err != nil {
			return err
		}
		matched, unknown = MatchStatement(open, lines)
		for _, m := range matched {
			if _, err := tx.Exec(r.Context(), `UPDATE cod_receivables SET remitted_piasters = $2, fees_piasters = $3, remittance_ref = $4, status = $5
				WHERE shipment_id = $1`, ids[m.TrackingNumber], int64(m.Remitted), int64(m.Fees), m.Ref, m.Status); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"matched": matched, "unknown": unknown})
}

func openReceivables(ctx context.Context, tx pgx.Tx, tid uuid.UUID, carrier string) ([]Receivable, map[string]uuid.UUID, error) {
	rows, err := tx.Query(ctx, `SELECT s.id, s.tracking_number, c.expected_cod_piasters FROM cod_receivables c
		JOIN carrier_shipments s ON s.id = c.shipment_id
		WHERE c.tenant_id = $1 AND s.carrier = $2 AND c.status IN ('expected', 'collected')`, tid, carrier)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	var out []Receivable
	ids := map[string]uuid.UUID{}
	for rows.Next() {
		var id uuid.UUID
		var rc Receivable
		var exp int64
		if err := rows.Scan(&id, &rc.TrackingNumber, &exp); err != nil {
			return nil, nil, err
		}
		rc.Expected = money.Piasters(exp)
		ids[rc.TrackingNumber] = id
		out = append(out, rc)
	}
	return out, ids, rows.Err()
}
