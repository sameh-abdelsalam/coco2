// Package notify is the notifications center behind the bell (owner, 2026-11-29): low and
// finished stock, and new store orders. Events add a row inside their own transaction; the
// dashboard lists them and marks them read.
package notify

import (
	"context"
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

// Kinds of notifications.
const (
	KindLowStock   = "low_stock"
	KindOutOfStock = "out_of_stock"
	KindStoreOrder = "store_order"
)

// AddInTx writes a notification inside the caller's tenant transaction.
func AddInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, kind, title, body, link string) error {
	_, err := tx.Exec(ctx, `INSERT INTO notifications (tenant_id, kind, title, body, link) VALUES ($1, $2, $3, $4, $5)`,
		tid, kind, title, body, link)
	return err
}

// Notification is one row of the bell.
type Notification struct {
	ID        int64      `json:"id"`
	Kind      string     `json:"kind"`
	Title     string     `json:"title"`
	Body      string     `json:"body,omitempty"`
	Link      string     `json:"link,omitempty"`
	CreatedAt time.Time  `json:"createdAt"`
	ReadAt    *time.Time `json:"readAt,omitempty"`
}

// Handler serves GET /admin/notifications and POST /admin/notifications/read.
type Handler struct{ pool *pgxpool.Pool }

func NewHandler(pool *pgxpool.Pool) *Handler { return &Handler{pool: pool} }

func (h *Handler) Routes(r chi.Router) {
	r.Get("/notifications", h.list)
	r.Post("/notifications/read", h.read)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	out := []Notification{}
	var unread int
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		if err := tx.QueryRow(r.Context(), `SELECT COUNT(*) FROM notifications WHERE tenant_id = $1 AND read_at IS NULL`, tid).Scan(&unread); err != nil {
			return err
		}
		rows, err := tx.Query(r.Context(), `SELECT id, kind, title, body, link, created_at, read_at FROM notifications
			WHERE tenant_id = $1 ORDER BY created_at DESC, id DESC LIMIT 50`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var n Notification
			if err := rows.Scan(&n.ID, &n.Kind, &n.Title, &n.Body, &n.Link, &n.CreatedAt, &n.ReadAt); err != nil {
				return err
			}
			out = append(out, n)
		}
		return rows.Err()
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out, "unread": unread})
}

// read marks the given notifications as read, or all of them when ids is empty.
func (h *Handler) read(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs []int64 `json:"ids"`
	}
	if err := httpx.DecodeJSON(r, &req, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات غير صالحة.", nil)
		return
	}
	tid := auth.TenantID(r)
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		if len(req.IDs) == 0 {
			_, err := tx.Exec(r.Context(), `UPDATE notifications SET read_at = NOW() WHERE tenant_id = $1 AND read_at IS NULL`, tid)
			return err
		}
		_, err := tx.Exec(r.Context(), `UPDATE notifications SET read_at = NOW() WHERE tenant_id = $1 AND id = ANY($2) AND read_at IS NULL`, tid, req.IDs)
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
