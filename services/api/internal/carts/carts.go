// Package carts serves the abandoned carts page: carts a visitor filled in the store and left
// without ordering. coco-worker registers them from the store carts (storefront.SweepCarts); the dashboard lists and deletes
// them, and keeps the WhatsApp recovery setting. Same fields as AbandonedCart in abandoned-carts-store.ts.
package carts

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/storefront"
)

// Cart is one abandoned cart; items are kept as the store front saved them (prices in pounds).
type Cart struct {
	ID           string          `json:"id"`
	Number       string          `json:"number"` // unified numbering (migration 0021)
	CustomerName string          `json:"customerName"`
	Phone        string          `json:"phone"`
	Items        json.RawMessage `json:"items"`
	Source       string          `json:"source,omitempty"`
	LastActivity time.Time       `json:"lastActivity"`
	Status       string          `json:"status"` // abandoned | recovered_self | recovered_whatsapp
	OrderNumber  string          `json:"orderNumber,omitempty"`
	// Value of the cart, how far the customer got, where they came from, the follow-up score
	// (0-100, higher first), the governorate, messages sent and the amount recovered.
	Value          money.Piasters  `json:"value"`
	Step           string          `json:"step"`
	Attribution    json.RawMessage `json:"attribution"`
	Governorate    string          `json:"governorate,omitempty"`
	Score          int             `json:"score"`
	MessagesSent   int             `json:"messagesSent"`
	RecoveredTotal money.Piasters  `json:"recoveredTotal"`
	CouponCode     string          `json:"couponCode,omitempty"`
}

// Store reads and deletes a store's abandoned carts.
type Store struct{ pool *pgxpool.Pool }

func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// cartColumns are the columns of one cart, in scanCart's order.
const cartColumns = `id::text, customer_name, phone, items, source, last_activity, status, order_number, number,
	value, step, attribution, governorate, score, messages_sent, recovered_total, coupon_code`

func scanCart(row pgx.Row) (Cart, error) {
	var c Cart
	err := row.Scan(&c.ID, &c.CustomerName, &c.Phone, &c.Items, &c.Source, &c.LastActivity, &c.Status, &c.OrderNumber, &c.Number,
		&c.Value, &c.Step, &c.Attribution, &c.Governorate, &c.Score, &c.MessagesSent, &c.RecoveredTotal, &c.CouponCode)
	return c, err
}

// List returns one page of carts matching the filters, with the tab counters of the period and search.
func (s *Store) List(ctx context.Context, tid uuid.UUID, p ListParams) (Page, error) {
	page := Page{Carts: []Cart{}, TabCounts: map[string]int{}}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		base, args := p.periodWhere()
		args[0] = tid
		var all, abandoned, self, wa int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*), COUNT(*) FILTER (WHERE status = 'abandoned'),
			COUNT(*) FILTER (WHERE status = 'recovered_self'), COUNT(*) FILTER (WHERE status = 'recovered_whatsapp')
			FROM abandoned_carts WHERE `+base, args...).Scan(&all, &abandoned, &self, &wa); err != nil {
			return err
		}
		page.TabCounts = map[string]int{"all": all, "attention": abandoned, "abandoned": abandoned, "recovered_self": self, "recovered_whatsapp": wa}
		where := base
		if t := tabSQL(p.Tab); t != "" {
			where += " AND " + t
		}
		page.Total = page.TabCounts[p.Tab]
		if tabSQL(p.Tab) == "" {
			page.Total = all
		}
		args = append(args, p.Limit, (p.Page-1)*p.Limit)
		rows, err := tx.Query(ctx, fmt.Sprintf(`SELECT %s FROM abandoned_carts WHERE %s ORDER BY %s LIMIT $%d OFFSET $%d`,
			cartColumns, where, p.orderSQL(), len(args)-1, len(args)), args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			c, err := scanCart(rows)
			if err != nil {
				return err
			}
			page.Carts = append(page.Carts, c)
		}
		return rows.Err()
	})
	return page, err
}

// Delete removes carts by id; ids of other stores or unknown ids are ignored. The store cart each
// came from is marked, so the next pass does not list it again unless the customer comes back to it.
func (s *Store) Delete(ctx context.Context, tid uuid.UUID, ids []string) error {
	valid := make([]uuid.UUID, 0, len(ids))
	for _, id := range ids {
		if u, err := uuid.Parse(id); err == nil {
			valid = append(valid, u)
		}
	}
	if len(valid) == 0 {
		return nil
	}
	// Again: a checkout of the same cart locks the two rows the other way round.
	return db.WithTenantTxAgain(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `WITH gone AS (DELETE FROM abandoned_carts WHERE tenant_id = $1 AND id = ANY($2) RETURNING cart_id)
			UPDATE storefront_carts SET dropped_at = NOW() WHERE tenant_id = $1 AND id IN (SELECT cart_id FROM gone)`, tid, valid)
		return err
	})
}

// Handler serves GET /admin/carts, DELETE /admin/carts/{id} and POST /admin/carts/bulk-delete.
type Handler struct{ store *Store }

func NewHandler(store *Store) *Handler { return &Handler{store: store} }

func (h *Handler) Routes(r chi.Router) {
	r.Get("/carts", h.List)
	r.Get("/carts/recovery", h.GetRecovery)
	r.Get("/carts/stats", h.Stats)
	r.With(auth.RequireRole("owner")).Post("/carts/recovery", h.SaveRecovery) // the store's rules are the owner's
	r.Post("/carts/bulk-delete", h.BulkDelete)
	r.Delete("/carts/{id}", h.DeleteOne)
}

// GetRecovery returns the store's recovery settings, complete (defaults for what was never saved).
func (s *Store) GetRecovery(ctx context.Context, tid uuid.UUID) (storefront.RecoverySettings, error) {
	out := storefront.DefaultRecoverySettings()
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var raw []byte
		err := tx.QueryRow(ctx, `SELECT cart_recovery FROM store_settings WHERE tenant_id = $1`, tid).Scan(&raw)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && (len(raw) == 0 || string(raw) == "{}")) {
			return nil
		}
		if err != nil {
			return err
		}
		out = storefront.RecoverySettings{}
		return json.Unmarshal(raw, &out)
	})
	return out.Normalize(), err
}

// SaveRecovery replaces the store's recovery settings.
func (s *Store) SaveRecovery(ctx context.Context, tid uuid.UUID, in storefront.RecoverySettings) error {
	raw, err := json.Marshal(in)
	if err != nil {
		return err
	}
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO store_settings (tenant_id, cart_recovery) VALUES ($1, $2::jsonb)
			ON CONFLICT (tenant_id) DO UPDATE SET cart_recovery = EXCLUDED.cart_recovery, updated_at = NOW()`, tid, string(raw))
		return err
	})
}

func (h *Handler) GetRecovery(w http.ResponseWriter, r *http.Request) {
	rec, err := h.store.GetRecovery(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": rec})
}

func (h *Handler) SaveRecovery(w http.ResponseWriter, r *http.Request) {
	var in storefront.RecoverySettings
	if err := httpx.DecodeJSON(r, &in, 32<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات السلات المتروكة غير صالحة.", nil)
		return
	}
	in = in.Normalize()
	if fields := in.Validate(); len(fields) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع إعدادات السلات المتروكة.", fields)
		return
	}
	if err := h.store.SaveRecovery(r.Context(), auth.TenantID(r), in); err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": in, "message": "تم حفظ إعدادات السلات المتروكة"})
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	page, err := h.store.List(r.Context(), auth.TenantID(r), ParseListParams(r.URL.Query()))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, page)
}

func (h *Handler) DeleteOne(w http.ResponseWriter, r *http.Request) {
	if err := h.store.Delete(r.Context(), auth.TenantID(r), []string{chi.URLParam(r, "id")}); err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) BulkDelete(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs []string `json:"ids"`
	}
	if err := httpx.DecodeJSON(r, &req, 64<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if err := h.store.Delete(r.Context(), auth.TenantID(r), req.IDs); err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
