// Package carts serves the abandoned carts page: carts a visitor filled in the store and left
// without ordering. The store front writes them (not built yet); the dashboard lists and deletes
// them. Same fields as AbandonedCart in abandoned-carts-store.ts.
package carts

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/httpx"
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
}

// Store reads and deletes a store's abandoned carts.
type Store struct{ pool *pgxpool.Pool }

func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// List returns the store's carts, the most recent activity first.
func (s *Store) List(ctx context.Context, tid uuid.UUID) ([]Cart, error) {
	out := []Cart{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id::text, customer_name, phone, items, source, last_activity, status, order_number, number
			FROM abandoned_carts WHERE tenant_id = $1 ORDER BY last_activity DESC`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var c Cart
			if err := rows.Scan(&c.ID, &c.CustomerName, &c.Phone, &c.Items, &c.Source, &c.LastActivity, &c.Status, &c.OrderNumber, &c.Number); err != nil {
				return err
			}
			out = append(out, c)
		}
		return rows.Err()
	})
	return out, err
}

// Delete removes carts by id; ids of other stores or unknown ids are ignored.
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
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `DELETE FROM abandoned_carts WHERE tenant_id = $1 AND id = ANY($2)`, tid, valid)
		return err
	})
}

// Handler serves GET /admin/carts, DELETE /admin/carts/{id} and POST /admin/carts/bulk-delete.
type Handler struct{ store *Store }

func NewHandler(store *Store) *Handler { return &Handler{store: store} }

func (h *Handler) Routes(r chi.Router) {
	r.Get("/carts", h.List)
	r.Post("/carts/bulk-delete", h.BulkDelete)
	r.Delete("/carts/{id}", h.DeleteOne)
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.List(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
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
