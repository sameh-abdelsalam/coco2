package ads

import (
	"context"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/money"
)

// Source is the store's orders from one source (meta, tiktok, google, whatsapp, direct...) over a
// period, counted on the server so the ads center never reads every order (owner, 2026-11-30).
// Delivered orders are the ones that reached the customer and kept at least part of their value
// (delivered, partial return, exchange); Kept is their value after every refund, never below zero.
type Source struct {
	Source    string         `json:"source"`
	Orders    int            `json:"orders"`
	Revenue   money.Piasters `json:"revenue"`
	Delivered int            `json:"delivered"`
	Kept      money.Piasters `json:"kept"`
}

// Sources groups the orders created in [from, to] by source, most orders first. A zero from means
// from the store's first order.
func (s *Store) Sources(ctx context.Context, tid uuid.UUID, from, to time.Time) ([]Source, error) {
	out := []Source{}
	end := to.AddDate(0, 0, 1)
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `WITH refunds AS (
				SELECT order_id, SUM(amount_piasters) AS refunded FROM order_money_ledger
				WHERE tenant_id = $1 AND kind = 'refund' GROUP BY order_id
			)
			SELECT COALESCE(NULLIF(o.source, ''), 'direct'),
				COUNT(*),
				COALESCE(SUM(o.total_piasters), 0)::bigint,
				COUNT(*) FILTER (WHERE o.delivery_status IN ('delivered','partial_return','exchanged')),
				COALESCE(SUM(GREATEST(o.total_piasters - COALESCE(r.refunded, 0), 0))
					FILTER (WHERE o.delivery_status IN ('delivered','partial_return','exchanged')), 0)::bigint
			FROM orders o LEFT JOIN refunds r ON r.order_id = o.id
			WHERE o.tenant_id = $1 AND o.created_at >= $2 AND o.created_at < $3 AND NOT o.uncounted
			GROUP BY 1 ORDER BY 2 DESC, 1`, tid, from, end)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var x Source
			if err := rows.Scan(&x.Source, &x.Orders, &x.Revenue, &x.Delivered, &x.Kept); err != nil {
				return err
			}
			out = append(out, x)
		}
		return rows.Err()
	})
	return out, err
}

// sources answers GET /admin/ads/sources?from=YYYY-MM-DD&to=YYYY-MM-DD. Without from it counts
// from the first order; without to it counts up to today.
func (h *Handler) sources(w http.ResponseWriter, r *http.Request) {
	to := time.Now().UTC().Truncate(24 * time.Hour)
	var from time.Time
	if v, err := time.Parse("2006-01-02", r.URL.Query().Get("from")); err == nil {
		from = v
	}
	if v, err := time.Parse("2006-01-02", r.URL.Query().Get("to")); err == nil {
		to = v
	}
	if to.Before(from) {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "اختر فترة صحيحة.", nil)
		return
	}
	list, err := h.store.Sources(r.Context(), auth.TenantID(r), from, to)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}
