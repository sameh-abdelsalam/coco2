package orders

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/money"
)

// Refused checkouts (tab «محاولات لم تكتمل» of the suspect orders page): the store could not take the
// order, so the merchant sees who tried and may contact them or lift the block.

// RefusedCheckout is one phone's refused tries of one day.
type RefusedCheckout struct {
	ID           string         `json:"id"`
	CustomerName string         `json:"customerName"`
	Phone        string         `json:"phone"`
	Products     string         `json:"products"`
	Value        money.Piasters `json:"value"`
	Reason       string         `json:"reason"` // RefusedBlocked | RefusedBusy
	Tries        int            `json:"tries"`
	LastAt       time.Time      `json:"lastAt"`
	CustomerID   string         `json:"customerId,omitempty"` // the customer's file, when there is one
}

// Why a checkout was refused.
const (
	RefusedBlocked = "blocked" // the number is blocked in the store
	RefusedBusy    = "busy"    // far too many tries from one address
)

// refusedADay caps the rows a script can write to one store in a day.
const refusedADay = 500

// AddRefused records a refused checkout (one row a day for a phone).
func AddRefused(ctx context.Context, tx pgx.Tx, tid uuid.UUID, r RefusedCheckout) error {
	_, err := tx.Exec(ctx, `INSERT INTO refused_checkouts (tenant_id, day, phone, customer_name, products, value_piasters, reason)
		SELECT $1, d.day, $2, $3, $4, $5, $6 FROM (SELECT (NOW() AT TIME ZONE 'Africa/Cairo')::date AS day) d
		WHERE (SELECT COUNT(*) FROM refused_checkouts x WHERE x.tenant_id = $1 AND x.day = d.day) < $7
		ON CONFLICT (tenant_id, day, phone) DO UPDATE SET customer_name = EXCLUDED.customer_name, products = EXCLUDED.products,
			value_piasters = EXCLUDED.value_piasters, reason = EXCLUDED.reason, tries = refused_checkouts.tries + 1, last_at = NOW()`,
		tid, r.Phone, clip(r.CustomerName, 120), clip(r.Products, 500), r.Value, r.Reason, refusedADay)
	if err != nil {
		return err
	}
	return events.Notify(ctx, tx, tid, "refused-checkouts.changed", nil)
}

func clip(s string, n int) string {
	if r := []rune(strings.TrimSpace(s)); len(r) > n {
		return string(r[:n])
	}
	return strings.TrimSpace(s)
}

// ListRefused answers GET /admin/orders/refused: newest first, without who ordered afterwards.
func (h *Handler) ListRefused(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page, _ := strconv.Atoi(q.Get("page"))
	limit, _ := strconv.Atoi(q.Get("limit"))
	list, total, err := h.store.Refused(r.Context(), auth.TenantID(r), q.Get("search"), min(max(page, 1), 100000), min(max(limit, 1), 200))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list, "total": total})
}

// Refused reads one page of the store's refused checkouts and their total.
func (s *Store) Refused(ctx context.Context, tid uuid.UUID, search string, page, limit int) ([]RefusedCheckout, int, error) {
	list, total := []RefusedCheckout{}, 0
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT f.id::text, f.customer_name, f.phone, f.products, f.value_piasters, f.reason, f.tries, f.last_at,
				COALESCE((SELECT c.id::text FROM customers c WHERE c.tenant_id = $1 AND (c.phone_digits = f.phone OR c.alt_phone_digits = f.phone) LIMIT 1), ''),
				COUNT(*) OVER ()
			FROM refused_checkouts f WHERE f.tenant_id = $1 AND (strpos(f.phone, $2) > 0 OR strpos(lower(f.customer_name), $2) > 0)
				AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = $1 AND o.customer_phone_digits = f.phone AND o.created_at > f.last_at)
				AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = $1 AND o.customer_alt_phone_digits = f.phone AND o.customer_alt_phone <> '' AND o.created_at > f.last_at)
			ORDER BY f.last_at DESC LIMIT $3 OFFSET $4`, tid, strings.ToLower(strings.TrimSpace(search)), limit, (page-1)*limit)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var x RefusedCheckout
			if err := rows.Scan(&x.ID, &x.CustomerName, &x.Phone, &x.Products, &x.Value, &x.Reason, &x.Tries, &x.LastAt, &x.CustomerID, &total); err != nil {
				return err
			}
			list = append(list, x)
		}
		return rows.Err()
	})
	return list, total, err
}

// CleanupRefused deletes refused checkouts older than 30 days. Runs hourly in the worker.
func CleanupRefused(ctx context.Context, pool *pgxpool.Pool) error {
	rows, err := pool.Query(ctx, `SELECT id FROM tenants`)
	if err != nil {
		return err
	}
	tenants, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return err
	}
	var firstErr error
	for _, tid := range tenants {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `DELETE FROM refused_checkouts WHERE tenant_id = $1 AND last_at < NOW() - INTERVAL '30 days'`, tid)
			return err
		}); err != nil && firstErr == nil {
			firstErr = err // one store's failure must not leave every later store uncleaned
		}
	}
	return firstErr
}
