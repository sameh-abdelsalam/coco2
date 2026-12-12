// Package notify is the notifications center behind the bell (owner, 2026-11-29): low and
// finished stock, and new store orders. Events add a row inside their own transaction; the
// dashboard lists them and marks them read.
package notify

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/httpx"
)

// Kinds of notifications.
const (
	KindLowStock   = "low_stock"
	KindOutOfStock = "out_of_stock"
	KindStoreOrder = "store_order"
	// Order changes made without a team member: the customer, the carrier, a transfer or the system.
	KindOrderConfirmed = "order_confirmed"
	KindOrderCancelled = "order_cancelled"
	KindOrderDelivered = "order_delivered"
	KindOrderReturned  = "order_returned"
	KindOrderFailed    = "order_failed"
	KindOrderPaid      = "order_paid"
	KindMessage        = "message" // a customer's chat starts waiting for an answer
	KindChannel        = "channel" // a Meta channel or message template needs the merchant
	KindBilling        = "billing" // plan or message balance running out
)

// AddInTx writes a notification inside the caller's tenant transaction and, on commit, sends it to the
// store's open dashboards (notification.created), so the bell and the toast show it at once. ref names
// the event: a second notification with the same non-empty ref is dropped (one event, one notification).
func AddInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, kind, title, body, link, ref string) error {
	// The live event must stay under PostgreSQL's 8000-byte NOTIFY limit (a long chat message,
	// or a title carrying a long customer or product name): over it, the whole transaction
	// that wrote the notification fails with it.
	title, body = clip(title, 200), clip(body, 300)
	var n Notification
	err := tx.QueryRow(ctx, `INSERT INTO notifications (tenant_id, kind, title, body, link, ref) VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (tenant_id, ref) WHERE ref <> '' DO NOTHING RETURNING id, created_at`,
		tid, kind, title, body, link, ref).Scan(&n.ID, &n.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	n.Kind, n.Title, n.Body, n.Link = kind, title, body, link
	return events.Notify(ctx, tx, tid, "notification.created", n)
}

func clip(s string, max int) string {
	if r := []rune(s); len(r) > max {
		return string(r[:max]) + "..."
	}
	return s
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

// pageOf is the dashboard page a notification belongs to: the first part of its link ("/orders/x?y" is
// orders; no link is home).
const pageOf = `COALESCE(NULLIF(split_part(split_part(link, '?', 1), '/', 2), ''), 'home')`

// Handler serves GET /admin/notifications and POST /admin/notifications/read.
type Handler struct{ pool *pgxpool.Pool }

func NewHandler(pool *pgxpool.Pool) *Handler { return &Handler{pool: pool} }

func (h *Handler) Routes(r chi.Router) {
	r.Get("/notifications", h.list)
	r.Post("/notifications/read", h.read)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	kinds := visibleKinds(r)
	page := r.URL.Query().Get("page")
	out := []Notification{}
	var unread int
	byPage := map[string]int{}
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		// Unread per page, for the side menu and each page's «الإشعارات» tab.
		counts, err := tx.Query(r.Context(), `SELECT `+pageOf+`, COUNT(*) FROM notifications WHERE tenant_id = $1 AND read_at IS NULL
			AND ($2::text[] IS NULL OR kind = ANY($2)) GROUP BY 1`, tid, kinds)
		if err != nil {
			return err
		}
		for counts.Next() {
			var p string
			var n int
			if err := counts.Scan(&p, &n); err != nil {
				counts.Close()
				return err
			}
			byPage[p] = n
			unread += n
		}
		if err := counts.Err(); err != nil {
			return err
		}
		rows, err := tx.Query(r.Context(), `SELECT id, kind, title, body, link, created_at, read_at FROM notifications
			WHERE tenant_id = $1 AND ($2 = '' OR `+pageOf+` = $2) AND ($3::text[] IS NULL OR kind = ANY($3))
			ORDER BY created_at DESC, id DESC LIMIT 50`, tid, page, kinds)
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
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out, "unread": unread, "byPage": byPage})
}

// read marks the given notifications as read, or all of them when ids is empty.
func (h *Handler) read(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs []int64 `json:"ids"`
		// With no ids: only this page's notifications (empty: all of them).
		Page string `json:"page"`
	}
	if err := httpx.DecodeJSON(r, &req, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات غير صالحة.", nil)
		return
	}
	tid := auth.TenantID(r)
	kinds := visibleKinds(r)
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		if len(req.IDs) == 0 {
			_, err := tx.Exec(r.Context(), `UPDATE notifications SET read_at = NOW() WHERE tenant_id = $1 AND read_at IS NULL AND ($2 = '' OR `+pageOf+` = $2)
				AND ($3::text[] IS NULL OR kind = ANY($3))`, tid, req.Page, kinds)
			return err
		}
		_, err := tx.Exec(r.Context(), `UPDATE notifications SET read_at = NOW() WHERE tenant_id = $1 AND id = ANY($2) AND read_at IS NULL
			AND ($3::text[] IS NULL OR kind = ANY($3))`, tid, req.IDs, kinds)
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// visibleKinds is nil for the owner (every notification) and otherwise the kinds the member's
// permissions show (events.NoticeKinds): a notification names customers, orders and amounts.
func visibleKinds(r *http.Request) []string {
	can := func(p string) bool { return auth.Can(r.Context(), p) }
	if can(events.OwnerOnly) {
		return nil
	}
	return events.NoticeKinds(can)
}
