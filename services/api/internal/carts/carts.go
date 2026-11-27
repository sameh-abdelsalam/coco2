// Package carts serves the abandoned carts page: carts a visitor filled in the store and left
// without ordering. koko-worker registers them from the store carts (storefront.SweepCarts); the dashboard lists and deletes
// them, and keeps the WhatsApp recovery setting. Same fields as AbandonedCart in abandoned-carts-store.ts.
package carts

import (
	"context"
	"encoding/json"
	"errors"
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
	r.Get("/carts/recovery", h.GetRecovery)
	r.Post("/carts/recovery", h.SaveRecovery)
	r.Post("/carts/bulk-delete", h.BulkDelete)
	r.Delete("/carts/{id}", h.DeleteOne)
}

// Recovery is the WhatsApp recovery messages setting (store_settings.cart_recovery), the same
// shape as RecoverySettings in abandoned-carts-store.ts; koko-worker sends the messages
// (storefront.SweepCarts).
type Recovery struct {
	Enabled    bool            `json:"enabled"`
	First      RecoveryMessage `json:"first"`
	Second     RecoveryMessage `json:"second"`
	SendCoupon bool            `json:"sendCoupon"`
	CouponID   string          `json:"couponId,omitempty"`
}

// RecoveryMessage is one message; an empty text means the default text.
type RecoveryMessage struct {
	DelayMinutes int    `json:"delayMinutes"`
	Text         string `json:"text"`
}

func defaultRecovery() Recovery {
	return Recovery{First: RecoveryMessage{DelayMinutes: 30}, Second: RecoveryMessage{DelayMinutes: 1440}}
}

// GetRecovery returns the store's recovery setting; a store that saved none gets the defaults.
func (s *Store) GetRecovery(ctx context.Context, tid uuid.UUID) (Recovery, error) {
	out := defaultRecovery()
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var raw []byte
		err := tx.QueryRow(ctx, `SELECT cart_recovery FROM store_settings WHERE tenant_id = $1`, tid).Scan(&raw)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && (len(raw) == 0 || string(raw) == "{}")) {
			return nil
		}
		if err != nil {
			return err
		}
		return json.Unmarshal(raw, &out)
	})
	return out, err
}

// SaveRecovery replaces the store's recovery setting.
func (s *Store) SaveRecovery(ctx context.Context, tid uuid.UUID, in Recovery) error {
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
	var in Recovery
	if err := httpx.DecodeJSON(r, &in, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات رسائل الاسترجاع غير صالحة.", nil)
		return
	}
	fields := map[string]string{}
	// At least 5 minutes before the first message, and the second always after the first (up to 7 days).
	if in.First.DelayMinutes < 5 || in.First.DelayMinutes > 7*24*60 {
		fields["first"] = "اكتب مدة بين 5 دقائق و7 أيام."
	}
	if in.Second.DelayMinutes <= in.First.DelayMinutes || in.Second.DelayMinutes > 7*24*60 {
		fields["second"] = "اكتب مدة أطول من مدة الرسالة الأولى، وبحد أقصى 7 أيام."
	}
	if len(in.First.Text) > 1000 || len(in.Second.Text) > 1000 {
		fields["text"] = "نص الرسالة طويل جدًا."
	}
	if in.SendCoupon && in.CouponID == "" {
		fields["coupon"] = "اختر كود الخصم."
	}
	if len(fields) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع إعدادات رسائل الاسترجاع.", fields)
		return
	}
	if err := h.store.SaveRecovery(r.Context(), auth.TenantID(r), in); err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": in, "message": "تم حفظ رسائل الاسترجاع"})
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
