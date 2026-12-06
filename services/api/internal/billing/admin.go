package billing

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/httpx"
)

// Platform view (owner 2026-12-07): the CoCo owner sees every store's subscription and last
// payment. Only sign-in emails listed in PLATFORM_ADMIN_EMAILS may read it.

const storesPageSize = 30

// StoreRow is one store in the platform list.
type StoreRow struct {
	ID         uuid.UUID  `json:"id"`
	Name       string     `json:"name"`
	Slug       string     `json:"slug"`
	OwnerEmail string     `json:"ownerEmail"`
	CreatedAt  time.Time  `json:"createdAt"`
	PaidUntil  *time.Time `json:"paidUntil"`
	Active     bool       `json:"active"`
	LastPaidAt *time.Time `json:"lastPaidAt"`
	LastAmount *float64   `json:"lastAmount"`
	LastMethod string     `json:"lastMethod"`
	LastRef    string     `json:"lastRef"`
}

// Stores lists stores newest first, one page; paid=true keeps only stores subscribed now.
// Each store's owner and last payment are read under that store's own row security.
func (s *Store) Stores(ctx context.Context, page int, paid bool) ([]StoreRow, int, error) {
	filter := ""
	if paid {
		filter = "WHERE paid_until > NOW()"
	}
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM tenants `+filter).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := s.pool.Query(ctx, `SELECT id, name, slug::text, created_at, paid_until FROM tenants `+filter+`
		ORDER BY created_at DESC LIMIT $1 OFFSET $2`, storesPageSize, (page-1)*storesPageSize)
	if err != nil {
		return nil, 0, err
	}
	out := []StoreRow{}
	for rows.Next() {
		var r StoreRow
		if err := rows.Scan(&r.ID, &r.Name, &r.Slug, &r.CreatedAt, &r.PaidUntil); err != nil {
			rows.Close()
			return nil, 0, err
		}
		r.Active = r.PaidUntil != nil && r.PaidUntil.After(time.Now())
		out = append(out, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	for i := range out {
		r := &out[i]
		err := db.WithTenantTx(ctx, s.pool, r.ID, func(tx pgx.Tx) error {
			err := tx.QueryRow(ctx, `SELECT email FROM users WHERE tenant_id = $1 AND role = 'owner' ORDER BY created_at LIMIT 1`, r.ID).Scan(&r.OwnerEmail)
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			err = tx.QueryRow(ctx, `SELECT paid_at, amount::float8, method, easykash_ref FROM subscription_payments
				WHERE tenant_id = $1 AND status = 'paid' ORDER BY paid_at DESC LIMIT 1`, r.ID).Scan(&r.LastPaidAt, &r.LastAmount, &r.LastMethod, &r.LastRef)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			return err
		})
		if err != nil {
			return nil, 0, err
		}
	}
	return out, total, nil
}

// email is the signed-in user's email.
func (s *Store) email(ctx context.Context, tid, uid uuid.UUID) (string, error) {
	var e string
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT email FROM users WHERE tenant_id = $1 AND id = $2`, tid, uid).Scan(&e)
	})
	return strings.ToLower(e), err
}

// WithAdmins sets the emails allowed to read the platform list.
func (h *Handler) WithAdmins(emails []string) *Handler {
	h.admins = emails
	return h
}

// isAdmin reports whether the signed-in user's email is a platform admin.
func (h *Handler) isAdmin(r *http.Request) bool {
	if len(h.admins) == 0 {
		return false
	}
	c, _ := auth.ClaimsFromContext(r.Context())
	uid, err := uuid.Parse(c.UserID)
	if err != nil || c.DeviceID != "" {
		return false
	}
	e, err := h.store.email(r.Context(), auth.TenantID(r), uid)
	return err == nil && slices.Contains(h.admins, e)
}

func (h *Handler) stores(w http.ResponseWriter, r *http.Request) {
	if !h.isAdmin(r) {
		httpx.Error(w, http.StatusForbidden, "forbidden", "هذه الصفحة لإدارة المنصة فقط.", nil)
		return
	}
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	if page < 1 {
		page = 1
	}
	list, total, err := h.store.Stores(r.Context(), page, r.URL.Query().Get("paid") == "1")
	if err != nil {
		h.log.Error("platform stores", "err", err)
		httpx.Internal(w)
		return
	}
	all, paid, err := h.store.counts(r.Context())
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list, "total": total, "page": page, "pageSize": storesPageSize,
		"counts": map[string]int{"all": all, "paid": paid}})
}

// counts are the two tab numbers: every store and stores subscribed now.
func (s *Store) counts(ctx context.Context) (all, paid int, err error) {
	err = s.pool.QueryRow(ctx, `SELECT COUNT(*), COUNT(*) FILTER (WHERE paid_until > NOW()) FROM tenants`).Scan(&all, &paid)
	return
}
