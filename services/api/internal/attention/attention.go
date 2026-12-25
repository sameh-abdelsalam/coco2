// Package attention counts what waits for the merchant on each page (owner, 2026-11-28): the
// "تحتاج تدخّلك" tab of each list and the sidebar counters. The rules are the same as the
// dashboard's (apps/admin-dashboard/src/lib/attention.ts, and needs_action_reason for orders), so
// the numbers match on both sides:
//   - orders: an order in «يحتاج إجراء» (orders.needs_action_reason, kept by the engine)
//   - suspect orders: an order held for review (orders/review.go)
//   - returns: a case that is not closed, or closed with money still pending
//   - abandoned carts: a cart whose customer has not ordered
//   - collections: cash collected and not remitted, or remitted short
//   - damaged goods: a piece waiting for a decision
package attention

import (
	"context"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// Counts maps a page id (the dashboard's sidebar ids) to how many records wait there.
type Counts map[string]int

// pages: page id, the permission that may see it, and the SQL that counts it.
var pages = []struct{ id, perm, sql string }{
	{"orders", "orders.view", `SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND needs_action_reason <> ''`},
	{"suspect-orders", "orders.view", `SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND status_view = 'under_review'`},
	{"returns", "returns.view", `SELECT COUNT(*) FROM return_cases WHERE tenant_id = $1 AND (status <> 'closed' OR money_status IN ('refund_pending', 'collect_pending'))`},
	{"abandoned-carts", "carts.view", `SELECT COUNT(*) FROM abandoned_carts WHERE tenant_id = $1 AND status = 'abandoned'`},
	{"collections", "money.collections", `SELECT COUNT(*) FROM collections WHERE tenant_id = $1 AND status IN ('held', 'short')`},
	{"damaged", "returns.view", `SELECT COUNT(*) FROM damaged_items WHERE tenant_id = $1 AND status = 'pending'`},
}

// Store counts a store's waiting records.
type Store struct{ pool *pgxpool.Pool }

func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// Count returns the counts of the pages `can` allows (all of them for the owner).
func (s *Store) Count(ctx context.Context, tid uuid.UUID, can func(perm string) bool) (Counts, error) {
	out := Counts{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		for _, p := range pages {
			if !can(p.perm) && !(p.perm == "returns.view" && can("returns.manage")) {
				continue
			}
			var n int
			if err := tx.QueryRow(ctx, p.sql, tid).Scan(&n); err != nil {
				return err
			}
			out[p.id] = n
		}
		return nil
	})
	return out, err
}

// Handler serves GET /admin/attention: the waiting counts of the pages the member may see.
type Handler struct{ store *Store }

func NewHandler(store *Store) *Handler { return &Handler{store: store} }

func (h *Handler) Routes(r chi.Router) { r.Get("/attention", h.Get) }

func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	counts, err := h.store.Count(ctx, auth.TenantID(r), func(perm string) bool { return auth.Can(ctx, perm) })
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": counts})
}
