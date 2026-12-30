package auth

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// GET /auth/profile: the signed-in member's own account card for the settings tab
// «البيانات الشخصية» (owner, 2026-12-03: name and store data shown only; password and email change in account_change.go).

// Profile is the account card the settings tab shows.
type Profile struct {
	Name      string    `json:"name"`
	Phone     string    `json:"phone"` // sign-in mobile (shown only)
	Email     string    `json:"email"`
	Role      string    `json:"role"`
	Number    string    `json:"number"`
	StoreName string    `json:"storeName"`
	StoreLink string    `json:"storeLink"`
	CreatedAt time.Time `json:"createdAt"`
}

// ProfileStore reads what the account card needs beyond the user row.
type ProfileStore interface {
	ProfileExtras(ctx context.Context, tenantID, userID uuid.UUID) (storeName, storeLink string, createdAt time.Time, err error)
}

// ProfileExtras reads the store's shown name (settings first, the sign-up name otherwise), its
// link, and the date the account was made.
func (s *PGStore) ProfileExtras(ctx context.Context, tenantID, userID uuid.UUID) (string, string, time.Time, error) {
	var name, link string
	var created time.Time
	err := db.WithTenantTx(ctx, s.pool, tenantID, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx,
			`SELECT COALESCE(NULLIF(ss.store->>'name', ''), t.name), COALESCE(ss.store->>'link', ''), u.created_at
			   FROM users u
			   JOIN tenants t ON t.id = u.tenant_id
			   LEFT JOIN store_settings ss ON ss.tenant_id = u.tenant_id
			  WHERE u.id = $1 AND u.tenant_id = $2`,
			userID, tenantID,
		).Scan(&name, &link, &created)
	})
	return name, link, created, err
}

// GetProfile answers the account card of the signed-in, active member.
func (h *Handler) GetProfile(w http.ResponseWriter, r *http.Request) {
	c, _ := ClaimsFromContext(r.Context())
	tid, err1 := uuid.Parse(c.TenantID)
	uid, err2 := uuid.Parse(c.UserID)
	if err1 != nil || err2 != nil {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "بيانات الجلسة غير صالحة.", nil)
		return
	}
	u, err := h.store.FindUserByID(r.Context(), tid, uid)
	if err != nil && !errors.Is(err, ErrNotFound) {
		httpx.Internal(w) // a 401 would sign the merchant out for one moment of a database restart
		return
	}
	if err != nil || !u.Active {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "الحساب غير موجود.", nil)
		return
	}
	p := Profile{Name: u.Name, Phone: u.Phone, Email: u.Email, Role: u.Role, Number: u.Number}
	if ps, ok := h.store.(ProfileStore); ok {
		if p.StoreName, p.StoreLink, p.CreatedAt, err = ps.ProfileExtras(r.Context(), tid, uid); err != nil {
			httpx.Internal(w)
			return
		}
	}
	httpx.JSON(w, http.StatusOK, p)
}
