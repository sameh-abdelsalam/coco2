package whatsapp

import (
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// LogPageSize matches the dashboard tables (TABLE_PAGE_SIZE).
const LogPageSize = 30

// LogMessage is one row of the WhatsApp message log (owner, 2026-11-30): every message the store
// sent or tried to send, its time and what happened to it.
type LogMessage struct {
	ID          string     `json:"id"`
	Kind        string     `json:"kind"`   // confirmation | transfer_reminder | cart_recovery
	Status      string     `json:"status"` // waiting (queued or handed) | sent | failed
	Phone       string     `json:"phone"`
	Text        string     `json:"text"`
	Error       string     `json:"error,omitempty"`
	OrderID     string     `json:"orderId,omitempty"`
	OrderNumber string     `json:"orderNumber,omitempty"`
	Customer    string     `json:"customer,omitempty"`
	CreatedAt   time.Time  `json:"createdAt"`
	DoneAt      *time.Time `json:"doneAt,omitempty"`
}

// LogHandler serves GET /admin/whatsapp/messages.
type LogHandler struct{ pool *pgxpool.Pool }

// NewLogHandler returns the message log handler.
func NewLogHandler(pool *pgxpool.Pool) *LogHandler { return &LogHandler{pool: pool} }

// Routes mounts the log (owner only, with the rest of the WhatsApp screens).
func (h *LogHandler) Routes(r chi.Router) { r.Get("/whatsapp/messages", h.List) }

// statusWhere turns the tab into a filter; queued and handed both mean "still waiting".
func statusWhere(tab string) string {
	switch tab {
	case "waiting":
		return " AND m.status IN ('queued', 'handed')"
	case "sent", "failed":
		return " AND m.status = '" + tab + "'"
	}
	return ""
}

// List returns one page of messages, newest first, with a count per tab.
func (h *LogHandler) List(w http.ResponseWriter, r *http.Request) {
	tid := auth.TenantID(r)
	tab := r.URL.Query().Get("status")
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	if page < 1 {
		page = 1
	}
	items := []LogMessage{}
	counts := map[string]int{}
	var total int
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		var all, waiting, sent, failed int
		if err := tx.QueryRow(r.Context(), `SELECT COUNT(*), COUNT(*) FILTER (WHERE status IN ('queued', 'handed')),
			COUNT(*) FILTER (WHERE status = 'sent'), COUNT(*) FILTER (WHERE status = 'failed')
			FROM whatsapp_outbox WHERE tenant_id = $1`, tid).Scan(&all, &waiting, &sent, &failed); err != nil {
			return err
		}
		counts = map[string]int{"all": all, "waiting": waiting, "sent": sent, "failed": failed}
		total = all
		if n, ok := counts[tab]; ok {
			total = n
		}
		// One sweep can queue many rows in one transaction, all with the same created_at: the id
		// breaks the tie so a page never repeats or loses rows between loads.
		rows, err := tx.Query(r.Context(), `SELECT m.id::text, m.kind, m.status, m.phone, m.text, m.error,
				COALESCE(o.id::text, ''), COALESCE(o.order_number, ''), COALESCE(o.customer_name, ''), m.created_at, m.done_at
			FROM whatsapp_outbox m LEFT JOIN orders o ON o.id = m.order_id AND o.tenant_id = m.tenant_id
			WHERE m.tenant_id = $1`+statusWhere(tab)+`
			ORDER BY m.created_at DESC, m.id DESC LIMIT $2 OFFSET $3`, tid, LogPageSize, (page-1)*LogPageSize)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var m LogMessage
			if err := rows.Scan(&m.ID, &m.Kind, &m.Status, &m.Phone, &m.Text, &m.Error,
				&m.OrderID, &m.OrderNumber, &m.Customer, &m.CreatedAt, &m.DoneAt); err != nil {
				return err
			}
			if m.Status == "queued" || m.Status == "handed" {
				m.Status = "waiting"
			}
			items = append(items, m)
		}
		return rows.Err()
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": items, "total": total, "counts": counts, "pageSize": LogPageSize})
}
