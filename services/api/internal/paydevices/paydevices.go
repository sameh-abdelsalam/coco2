// Package paydevices gives each CoCo Pay phone (the payment confirmation app) its own device key.
// The phone signs in once with the dashboard account, then registers and keeps the key; unlike the
// 24-hour sign-in token the key does not expire, so the app keeps running for good, and the owner
// can revoke a phone at any time. A request with "Authorization: Device <key>" acts as the user who
// registered the phone, in that user's store (auth.RequireAuthWith).
package paydevices

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// Key format: kd1.<tenant id>.<device id>.<secret>. The tenant id is in the key because every table
// is behind tenant row security, so the lookup must know the store first.
const prefix = "kd1"

// ErrRevoked is returned for a key whose phone was revoked or removed (the middleware signs it out).
var ErrRevoked = auth.ErrDeviceRevoked

type Device struct {
	ID         uuid.UUID  `json:"id"`
	UserID     uuid.UUID  `json:"userId"`
	UserName   string     `json:"userName"`
	Name       string     `json:"name"`
	CreatedAt  time.Time  `json:"createdAt"`
	LastSeenAt *time.Time `json:"lastSeenAt"`
	Revoked    bool       `json:"revoked"`
	Number     string     `json:"number"` // DV-101 (migration 0021)
	// The phone's last report and when it was sent; when it last saved its setup (migration 0052).
	Health   json.RawMessage `json:"health"`
	HealthAt *time.Time      `json:"healthAt"`
	SetupAt  *time.Time      `json:"setupAt"`
	// Confirmed: the store has a transfer that paid an order (the trial step of the start list).
	Confirmed bool `json:"confirmed"`
}

type Store struct{ pool *pgxpool.Pool }

func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

func hash(secret string) []byte {
	h := sha256.Sum256([]byte(secret))
	return h[:]
}

// maxDevices bounds the live phones of one store, so keys are not minted without end. idleAfter: a
// phone that said nothing for this long has to sign in again (a working one reports every 15 minutes).
const (
	maxDevices = 20
	idleAfter  = "60 days"
)

var ErrTooManyDevices = errors.New("too many pay devices")

// Register adds a phone for the signed-in user and returns its key (shown once, never stored).
func (s *Store) Register(ctx context.Context, tid, uid uuid.UUID, name string) (Device, string, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return Device{}, "", err
	}
	secret := base64.RawURLEncoding.EncodeToString(raw)
	var d Device
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var live int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM pay_devices WHERE tenant_id = $1 AND revoked_at IS NULL
			AND COALESCE(last_seen_at, created_at) > NOW() - $2::interval`, tid, idleAfter).Scan(&live); err != nil {
			return err
		}
		if live >= maxDevices {
			return ErrTooManyDevices
		}
		return tx.QueryRow(ctx, `INSERT INTO pay_devices (tenant_id, user_id, name, secret_hash) VALUES ($1, $2, $3, $4)
			RETURNING id, user_id, name, created_at`, tid, uid, strings.TrimSpace(name), hash(secret)).Scan(&d.ID, &d.UserID, &d.Name, &d.CreatedAt)
	})
	if err != nil {
		return Device{}, "", err
	}
	return d, strings.Join([]string{prefix, tid.String(), d.ID.String(), secret}, "."), nil
}

// VerifyDevice checks a device key and returns the claims of the user who registered the phone.
// It implements auth.DeviceVerifier. The user must still be active.
func (s *Store) VerifyDevice(ctx context.Context, key string) (auth.Claims, error) {
	parts := strings.Split(key, ".")
	// The secret is 32 random bytes, base64url without padding: exactly 43 characters.
	if len(parts) != 4 || parts[0] != prefix || len(parts[3]) != 43 {
		return auth.Claims{}, ErrRevoked
	}
	tid, err1 := uuid.Parse(parts[1])
	did, err2 := uuid.Parse(parts[2])
	if err1 != nil || err2 != nil {
		return auth.Claims{}, ErrRevoked
	}
	var c auth.Claims
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var stored []byte
		var revoked *time.Time
		var active bool
		err := tx.QueryRow(ctx, `SELECT d.secret_hash, d.revoked_at, u.id::text, u.role, u.name, u.active
			FROM pay_devices d JOIN users u ON u.id = d.user_id AND u.tenant_id = d.tenant_id
			WHERE d.tenant_id = $1 AND d.id = $2 AND COALESCE(d.last_seen_at, d.created_at) > NOW() - $3::interval`, tid, did, idleAfter).Scan(&stored, &revoked, &c.UserID, &c.Role, &c.Name, &active)
		if err != nil {
			return err
		}
		if revoked != nil || !active || subtle.ConstantTimeCompare(stored, hash(parts[3])) != 1 {
			return ErrRevoked
		}
		// Seen at most once a minute, so a busy phone does not write on every request.
		_, err = tx.Exec(ctx, `UPDATE pay_devices SET last_seen_at = NOW() WHERE tenant_id = $1 AND id = $2
			AND (last_seen_at IS NULL OR last_seen_at < NOW() - INTERVAL '1 minute')`, tid, did)
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return auth.Claims{}, ErrRevoked
	}
	if err != nil {
		return auth.Claims{}, err
	}
	c.TenantID = tid.String()
	c.DeviceID = did.String()
	return c, nil
}

func (s *Store) List(ctx context.Context, tid uuid.UUID) ([]Device, error) {
	out := []Device{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT d.id, d.user_id, u.name, d.name, d.created_at, d.last_seen_at, d.revoked_at IS NOT NULL OR COALESCE(d.last_seen_at, d.created_at) <= NOW() - $2::interval, d.number, d.health, d.health_at, d.setup_at,
			EXISTS (SELECT 1 FROM incoming_transfers t WHERE t.tenant_id = $1 AND t.order_id IS NOT NULL)
			FROM pay_devices d JOIN users u ON u.id = d.user_id WHERE d.tenant_id = $1 ORDER BY d.created_at DESC LIMIT 100`, tid, idleAfter)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var d Device
			if err := rows.Scan(&d.ID, &d.UserID, &d.UserName, &d.Name, &d.CreatedAt, &d.LastSeenAt, &d.Revoked, &d.Number, &d.Health, &d.HealthAt, &d.SetupAt, &d.Confirmed); err != nil {
				return err
			}
			out = append(out, d)
		}
		return rows.Err()
	})
	return out, err
}

// Revoke stops a phone's key at once. It returns false when there is no such phone.
func (s *Store) Revoke(ctx context.Context, tid, id uuid.UUID) (bool, error) {
	var n int64
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE pay_devices SET revoked_at = COALESCE(revoked_at, NOW()) WHERE tenant_id = $1 AND id = $2`, tid, id)
		n = tag.RowsAffected()
		return err
	})
	return n > 0, err
}

// Handler serves the phone routes under /api/v1/admin.
type Handler struct{ store *Store }

func NewHandler(store *Store) *Handler { return &Handler{store: store} }

// Routes: registering needs the sign-in token (a phone key cannot add more phones); listing is
// open to the store's users; revoking is the owner's.
func (h *Handler) Routes(r chi.Router) {
	r.Post("/pay-devices", h.register)
	r.Get("/pay-devices", h.list)
	r.With(auth.RequireRole("owner")).Delete("/pay-devices/{id}", h.revoke)
	h.MeRoutes(r)
}

func (h *Handler) register(w http.ResponseWriter, r *http.Request) {
	c, _ := auth.ClaimsFromContext(r.Context())
	if c.DeviceID != "" {
		httpx.Error(w, http.StatusForbidden, "forbidden", "سجّل الدخول بالحساب لإضافة هاتف.", nil)
		return
	}
	var req struct {
		Name string `json:"name"`
	}
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	uid, err := uuid.Parse(c.UserID)
	if err != nil {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized", "بيانات الجلسة غير صالحة.", nil)
		return
	}
	if len([]rune(strings.TrimSpace(req.Name))) > 80 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "اسم الهاتف أطول من المسموح.", nil)
		return
	}
	d, key, err := h.store.Register(r.Context(), auth.TenantID(r), uid, req.Name)
	if errors.Is(err, ErrTooManyDevices) {
		httpx.Error(w, http.StatusUnprocessableEntity, "too_many_devices", "عدد الهواتف المرتبطة وصل إلى الحد الأقصى. ألغِ هاتفًا قديمًا أولًا.", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"device": d, "key": key})
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.List(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

func (h *Handler) revoke(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "الهاتف غير موجود.", nil)
		return
	}
	ok, err := h.store.Revoke(r.Context(), auth.TenantID(r), id)
	if err != nil {
		httpx.Internal(w)
		return
	}
	if !ok {
		httpx.Error(w, http.StatusNotFound, "not_found", "الهاتف غير موجود.", nil)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
