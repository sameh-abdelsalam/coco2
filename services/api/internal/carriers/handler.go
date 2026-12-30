package carriers

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/money"
)

// Handler serves the shipping-company connections (owner only: they hold the store's accounts).
// Remitter records a remittance for one order (collections.PGStore.RemitOrderTx, set from main so
// this package never imports collections).
type Remitter func(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string, arrived, fees money.Piasters, ref, by string) error

// WithRemitter makes a statement import record remittances on the orders (audit A51).
func (h *Handler) WithRemitter(f Remitter) *Handler {
	h.remit = f
	return h
}

type Handler struct {
	remit     Remitter
	pool      *pgxpool.Pool
	reg       *Registry
	store     *Store
	orders    OrderSource
	publicURL string
	appSecret string
	delivered DeliveredFunc
}

// DeliveredFunc tells the order its shipment was delivered, in the transaction that recorded it.
type DeliveredFunc func(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID, tracking string, collected *money.Piasters) error

// OnDelivered sets what a delivered shipment does to its order; unset, a person records it.
func (h *Handler) OnDelivered(f DeliveredFunc) { h.delivered = f }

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
	TestEnv      bool         `json:"testEnv"`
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
		v := carrierView{ID: c.ID(), Name: c.Name(), Capabilities: c.Capabilities(), TestEnv: SupportsTestEnv(c), Connections: []Connection{}}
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
	if okEnv && env == "test" && !SupportsTestEnv(c) {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "هذه الشركة ليس لها بيئة تجربة منفصلة، فالربط يكون ببيئة التشغيل فقط.", nil)
		return
	}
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
		if !errors.Is(err, ErrReconnect) && !errors.Is(err, ErrRejected) {
			failure(w, err) // the company did not answer: the values were never judged
			return
		}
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
		orderOf := map[string]string{}
		for _, o := range open {
			orderOf[o.TrackingNumber] = o.OrderID
		}
		short := []string{}
		for _, m := range matched {
			if m.Status == "discrepancy" {
				short = append(short, m.TrackingNumber)
				// Sent to the merchant for review (see MatchStatement): no money is recorded
				// and the receivable stays open, so a corrected statement can still settle
				// the full amount instead of the remainder being lost from tracking.
				continue
			}
			// The remittance also reaches the collections page and the order's money record
			// (A51); RemitOrderTx leaves an order with no open line to itself. The receivable
			// is settled by the update below, which a re-imported line never reaches: the open
			// list above no longer holds a settled receivable.
			if h.remit != nil && orderOf[m.TrackingNumber] != "" && m.Remitted+m.Fees > 0 {
				c, _ := auth.ClaimsFromContext(r.Context())
				if err := h.remit(r.Context(), tx, tid, orderOf[m.TrackingNumber], m.Remitted, m.Fees, m.Ref, c.Name); err != nil {
					return err
				}
			}
			if _, err := tx.Exec(r.Context(), `UPDATE cod_receivables SET remitted_piasters = $2, fees_piasters = $3, remittance_ref = $4, status = $5
				WHERE shipment_id = $1`, ids[m.TrackingNumber], int64(m.Remitted), int64(m.Fees), m.Ref, m.Status); err != nil {
				return err
			}
		}
		if len(short) == 0 {
			return nil
		}
		name := carrier
		if c, ok := h.reg.Get(carrier); ok {
			name = c.Name()
		}
		// Told once a day per company: importing the same file again repeats nothing.
		return notify.AddInTx(r.Context(), tx, tid, notify.KindCarrierShort, "مبالغ لا تطابق المتوقع في كشف "+name,
			"عدد الشحنات: "+strconv.Itoa(len(short))+"، ومنها "+short[0]+". راجعها مع الشركة، ولم يُسجل لها توريد.", "/collections",
			"carrier_short:"+carrier+":"+time.Now().UTC().Format(time.DateOnly)+":"+strconv.Itoa(len(short))+":"+short[0])
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	if matched == nil {
		matched = []Match{}
	}
	if unknown == nil {
		unknown = []StatementLine{}
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"matched": matched, "unknown": unknown})
}

func openReceivables(ctx context.Context, tx pgx.Tx, tid uuid.UUID, carrier string) ([]Receivable, map[string]uuid.UUID, error) {
	rows, err := tx.Query(ctx, `SELECT s.id, s.tracking_number, c.expected_cod_piasters, c.order_id::text FROM cod_receivables c
		JOIN carrier_shipments s ON s.id = c.shipment_id
		WHERE c.tenant_id = $1 AND s.carrier = $2 AND c.status IN ('expected', 'collected') ORDER BY s.id FOR UPDATE OF c, s`, tid, carrier)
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
		if err := rows.Scan(&id, &rc.TrackingNumber, &exp, &rc.OrderID); err != nil {
			return nil, nil, err
		}
		rc.Expected = money.Piasters(exp)
		ids[rc.TrackingNumber] = id
		out = append(out, rc)
	}
	return out, ids, rows.Err()
}
