// Package notify is the notifications center behind the bell (owner, 2026-11-29): low and
// finished stock, and new store orders. Events add a row inside their own transaction; the
// dashboard lists them and marks them read.
package notify

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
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
	// A transfer CoCo Pay read that paid no order (owner, 2026-12-14).
	KindTransferUnmatched = "transfer_unmatched"
	KindDesign            = "design" // the platform answered the store's design request
	// Links that stopped and money that came short (owner, 2026-12-26).
	KindCarrierLink   = "carrier_link"  // a shipping company refused the store's keys
	KindCarrierShort  = "carrier_short" // a company's statement pays less than it collected
	KindPayPhone      = "pay_phone"     // a CoCo Pay phone went silent
	KindDomain        = "domain"        // the store's own address has a problem
	KindWebhook       = "webhook"       // the store's outside website does not answer
	KindCartRecovered = "cart_recovered"
)

// groups are the tabs of the notifications page (owner, 2026-12-26). Every kind sits in one.
var groups = map[string][]string{
	"orders":   {KindStoreOrder, KindOrderConfirmed, KindOrderCancelled, KindOrderDelivered, KindOrderReturned, KindOrderFailed, KindCartRecovered},
	"money":    {KindOrderPaid, KindTransferUnmatched, KindCarrierShort},
	"stock":    {KindLowStock, KindOutOfStock},
	"messages": {KindMessage},
	"errors":   {KindChannel, KindCarrierLink, KindPayPhone, KindDomain, KindWebhook},
	"billing":  {KindBilling, KindDesign},
}

// kindsOf is nil for no group (every kind); an unknown group holds nothing.
func kindsOf(group string) []string {
	if group == "" {
		return nil
	}
	return append([]string{}, groups[group]...)
}

// groupOf is the tab a kind sits in, "" when it shows only under all.
func groupOf(kind string) string {
	for g, kinds := range groups {
		if slices.Contains(kinds, kind) {
			return g
		}
	}
	return ""
}

// AddInTx writes a notification inside the caller's tenant transaction and, on commit, sends it to the
// store's open dashboards (notification.created), so the bell and the toast show it at once. ref names
// the event: a second notification with the same non-empty ref is dropped (one event, one notification).
func AddInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, kind, title, body, link, ref string) error {
	// The live event must stay under PostgreSQL's 8000-byte NOTIFY limit (a long chat message,
	// or a title carrying a long customer or product name): over it, the whole transaction
	// that wrote the notification fails with it.
	title, body = clip(title, 200), clip(body, 300)
	// The bell opens the link in the dashboard: only a local path, never an outside address
	// a caller might one day pass by mistake.
	if len(link) > 300 || !strings.HasPrefix(link, "/") || strings.HasPrefix(link, "//") {
		link = "/"
	}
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

// ClearKindInTx removes every notification of one kind, inside the caller's tenant transaction, and
// tells open dashboards to read the bell again: a subscription that runs again makes every earlier
// warning about its end untrue (owner, 2026-12-14).
func ClearKindInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, kind string) error {
	tag, err := tx.Exec(ctx, `DELETE FROM notifications WHERE tenant_id = $1 AND kind = $2`, tid, kind)
	if err != nil || tag.RowsAffected() == 0 {
		return err
	}
	return events.Notify(ctx, tx, tid, "notifications.changed", map[string]any{})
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
const pageOf = `COALESCE(NULLIF(split_part(split_part(n.link, '?', 1), '/', 2), ''), 'home')`

// Handler serves GET /admin/notifications and POST /admin/notifications/read.
type Handler struct{ pool *pgxpool.Pool }

func NewHandler(pool *pgxpool.Pool) *Handler { return &Handler{pool: pool} }

func (h *Handler) Routes(r chi.Router) {
	r.Get("/notifications", h.list)
	r.Post("/notifications/read", h.read)
}

// unreadBy is true when user $U has not read notification n (notification_reads).
const unreadBy = `NOT EXISTS (SELECT 1 FROM notification_reads nr WHERE nr.notification_id = n.id AND nr.user_id = $U)`

// pageSize is how many notifications one read returns; ?before=<id> reads the next older ones.
const pageSize = 50

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	uid, ok := userID(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "سجّل الدخول مرة أخرى.", nil)
		return
	}
	kinds := visibleKinds(r)
	want := kindsOf(r.URL.Query().Get("group"))
	before, _ := strconv.ParseInt(r.URL.Query().Get("before"), 10, 64)
	out := []Notification{}
	var unread int
	byPage, byGroup := map[string]int{}, map[string]int{}
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		// Unread per page for this user, for the side menu, and per group, for the page's tabs.
		counts, err := tx.Query(r.Context(), `SELECT `+pageOf+`, n.kind, COUNT(*) FROM notifications n WHERE n.tenant_id = $1
			AND ($2::text[] IS NULL OR n.kind = ANY($2)) AND `+strings.ReplaceAll(unreadBy, "$U", "$3")+` GROUP BY 1, 2`, tid, kinds, uid)
		if err != nil {
			return err
		}
		for counts.Next() {
			var p, kind string
			var c int
			if err := counts.Scan(&p, &kind, &c); err != nil {
				counts.Close()
				return err
			}
			byPage[p] += c
			if g := groupOf(kind); g != "" {
				byGroup[g] += c
			}
			unread += c
		}
		if err := counts.Err(); err != nil {
			return err
		}
		rows, err := tx.Query(r.Context(), `SELECT n.id, n.kind, n.title, n.body, n.link, n.created_at, nr.read_at FROM notifications n
			LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = $4
			WHERE n.tenant_id = $1 AND ($2::text[] IS NULL OR n.kind = ANY($2)) AND ($3::text[] IS NULL OR n.kind = ANY($3)) AND ($5::bigint = 0 OR n.id < $5)
			ORDER BY n.id DESC LIMIT `+strconv.Itoa(pageSize+1), tid, want, kinds, uid, before)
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
	more := len(out) > pageSize
	if more {
		out = out[:pageSize]
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out, "unread": unread, "byPage": byPage, "byGroup": byGroup, "more": more})
}

// read marks the given notifications as read for the signed-in user, or all of them (of one group)
// when ids is empty. Other members keep their own unread ones.
func (h *Handler) read(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs []int64 `json:"ids"`
		// With no ids: only this group's notifications (empty: all of them).
		Group string `json:"group"`
		// Record is the address of a record the user has just opened: its own notifications are read.
		Record string `json:"record"`
	}
	if err := httpx.DecodeJSON(r, &req, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات غير صالحة.", nil)
		return
	}
	uid, ok := userID(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "سجّل الدخول مرة أخرى.", nil)
		return
	}
	tid := auth.TenantID(r)
	if req.Record != "" {
		// Known by its link, or by its ref when the link leads elsewhere (an order held for review).
		if err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
			_, err := readInTx(r.Context(), tx, tid, uid, `(split_part(n.link, '?', 1) IN ($3::text, $3::text || '/edit')
				OR n.ref LIKE 'order:' || split_part($3::text, '/', 3) || ':%')`, req.Record)
			return err
		}); err != nil {
			httpx.Internal(w)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	kinds := visibleKinds(r)
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `INSERT INTO notification_reads (notification_id, user_id, tenant_id)
			SELECT n.id, $4, n.tenant_id FROM notifications n WHERE n.tenant_id = $1 AND ($3::text[] IS NULL OR n.kind = ANY($3))
			AND (CASE WHEN cardinality($5::bigint[]) > 0 THEN n.id = ANY($5) ELSE ($2::text[] IS NULL OR n.kind = ANY($2)) END)
			AND `+strings.ReplaceAll(unreadBy, "$U", "$4")+`
			ON CONFLICT DO NOTHING`, tid, kindsOf(req.Group), kinds, uid, req.IDs)
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// readInTx marks as read, for one user, their unread notifications that match where ($3 is arg), and
// says how many were.
func readInTx(ctx context.Context, tx pgx.Tx, tid, uid uuid.UUID, where, arg string) (int64, error) {
	tag, err := tx.Exec(ctx, `INSERT INTO notification_reads (notification_id, user_id, tenant_id)
		SELECT n.id, $2::uuid, n.tenant_id FROM notifications n WHERE n.tenant_id = $1 AND `+where+`
		AND `+strings.ReplaceAll(unreadBy, "$U", "$2")+` ON CONFLICT DO NOTHING`, tid, uid, arg)
	return tag.RowsAffected(), err
}

// ReadChatInTx marks a conversation's notifications as read for the member who opened or answered it.
func ReadChatInTx(ctx context.Context, tx pgx.Tx, r *http.Request, conversation uuid.UUID) error {
	uid, ok := userID(r)
	if !ok {
		return nil
	}
	tid := auth.TenantID(r)
	n, err := readInTx(ctx, tx, tid, uid, `n.kind = '`+KindMessage+`' AND n.ref IN
		(SELECT 'msg:' || m.external_id FROM messages m WHERE m.tenant_id = $1 AND m.conversation_id = $3::uuid AND m.direction = 'in')`, conversation.String())
	if err != nil || n == 0 {
		return err
	}
	return events.Notify(ctx, tx, tid, "notifications.changed", map[string]any{})
}

// userID is the signed-in user; each one reads the notifications for themself.
func userID(r *http.Request) (uuid.UUID, bool) {
	c, ok := auth.ClaimsFromContext(r.Context())
	if !ok {
		return uuid.Nil, false
	}
	id, err := uuid.Parse(c.UserID)
	return id, err == nil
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
