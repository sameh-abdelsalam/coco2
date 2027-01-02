package auth

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
)

var (
	ErrEmailExists = errors.New("البريد الإلكتروني مسجّل بالفعل.")
	ErrPhoneExists = errors.New("رقم الموبايل مسجّل بالفعل.")
	ErrSlugExists  = errors.New("رابط المتجر مستخدم بالفعل.")
	ErrNotFound    = errors.New("غير موجود.")
)

// User represents a tenant member (owner or employee).
type User struct {
	ID           uuid.UUID `json:"id"`
	TenantID     uuid.UUID `json:"tenantId"`
	Name         string    `json:"name"`
	Phone        string    `json:"phone"` // sign-in id, 01xxxxxxxxx (migration 0077)
	Email        string    `json:"email"` // optional contact
	PasswordHash string    `json:"-"`
	Role         string    `json:"role"`
	Active       bool      `json:"active"`
	Number       string    `json:"number"` // EM-101 (migration 0021)
	// Suspended: the platform stopped this store (tenants.status); its team cannot sign in.
	Suspended bool `json:"-"`
}

// Store defines persistence operations for auth and tenants.
type Store interface {
	RegisterTenantAndOwner(ctx context.Context, storeName, storeSlug, ownerName, phone, email, passwordHash string) (User, error)
	FindUserByPhone(ctx context.Context, phone string) (User, error)
	// SlugTaken reports whether a store already uses this link.
	SlugTaken(ctx context.Context, slug string) (bool, error)
	// EmailTaken reports whether an account already uses this email (checked before a sign-up code is sent).
	EmailTaken(ctx context.Context, email string) (bool, error)
	FindUserByID(ctx context.Context, tenantID, userID uuid.UUID) (User, error)
	CreateEmployee(ctx context.Context, tenantID uuid.UUID, name, phone, passwordHash string) (User, error)
	ListEmployees(ctx context.Context, tenantID uuid.UUID) ([]User, error)
}

// PGStore implements Store on PostgreSQL with tenant RLS.
type PGStore struct {
	pool      *pgxpool.Pool
	storeHost string // a new store's link is <slug>.<storeHost>
}

func NewPGStore(pool *pgxpool.Pool) *PGStore {
	return &PGStore{pool: pool}
}

// WithStoreHost sets the host every store opens on (config StoreHost).
func (s *PGStore) WithStoreHost(host string) *PGStore {
	s.storeHost = host
	return s
}

func (s *PGStore) RegisterTenantAndOwner(ctx context.Context, storeName, storeSlug, ownerName, phone, email, passwordHash string) (User, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var tenantID uuid.UUID
	err = tx.QueryRow(ctx,
		`INSERT INTO tenants (slug, name, paid_until) VALUES ($1, $2, ((NOW() AT TIME ZONE 'Africa/Cairo')::date + 6)::timestamp AT TIME ZONE 'Africa/Cairo') RETURNING id`,
		storeSlug, storeName,
	).Scan(&tenantID)
	if err != nil {
		if isUniqueViolation(err) {
			return User{}, ErrSlugExists
		}
		return User{}, err
	}

	if _, err := tx.Exec(ctx, "SELECT set_config('app.current_tenant_id', $1, true)", tenantID.String()); err != nil {
		return User{}, err
	}

	var u User
	err = tx.QueryRow(ctx,
		`INSERT INTO users (tenant_id, name, phone, email, password_hash, role)
		 VALUES ($1, $2, NULLIF($3, ''), NULLIF($4, ''), $5, 'owner')
		 RETURNING id, tenant_id, name, COALESCE(phone, ''), COALESCE(email, ''), password_hash, role, active, number`,
		tenantID, ownerName, phone, email, passwordHash,
	).Scan(&u.ID, &u.TenantID, &u.Name, &u.Phone, &u.Email, &u.PasswordHash, &u.Role, &u.Active, &u.Number)
	if err != nil {
		if isUniqueViolation(err) {
			return User{}, uniqueErr(err)
		}
		return User{}, err
	}

	// Built with the JSON encoder: a name holding a control character or a quote must still be
	// valid JSON, or the cast below refuses the whole sign-up.
	storeJSON, err := json.Marshal(struct {
		Active bool   `json:"active"`
		Name   string `json:"name"`
		Link   string `json:"link"`
	}{true, storeName, "https://" + storeSlug + "." + strings.TrimPrefix(strings.TrimPrefix(s.storeHost, "https://"), "http://")})
	if err != nil {
		return User{}, err
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO store_settings (tenant_id, store) VALUES ($1, $2::jsonb)`,
		tenantID, storeJSON,
	); err != nil {
		return User{}, err
	}

	// Cash on delivery is on in every store from its first day and never turned off (owner, 2027-01-01).
	if _, err := tx.Exec(ctx, `INSERT INTO integrations (id, tenant_id, kind, name, installed, enabled) VALUES ('cod', $1, 'payment', 'الدفع عند الاستلام', true, true)`, tenantID); err != nil {
		return User{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return User{}, err
	}
	return u, nil
}

func (s *PGStore) FindUserByPhone(ctx context.Context, phone string) (User, error) {
	// Login finds the tenant from the mobile, before any tenant is known. Row-level security is
	// forced (migration 0008), so this one read turns on the login_lookup_users policy for its
	// own transaction only.
	var u User
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "SELECT set_config('app.login_lookup', 'on', true)"); err != nil {
		return User{}, err
	}
	err = tx.QueryRow(ctx,
		`SELECT u.id, u.tenant_id, u.name, u.phone, COALESCE(u.email, ''), u.password_hash, u.role, u.active, u.number, t.status <> 'active'
		 FROM users u JOIN tenants t ON t.id = u.tenant_id WHERE u.phone = $1`,
		phone,
	).Scan(&u.ID, &u.TenantID, &u.Name, &u.Phone, &u.Email, &u.PasswordHash, &u.Role, &u.Active, &u.Number, &u.Suspended)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	return u, err
}

// EmailTaken reads across stores under the one-shot login_lookup policy, like FindUserByPhone.
func (s *PGStore) EmailTaken(ctx context.Context, email string) (bool, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "SELECT set_config('app.login_lookup', 'on', true)"); err != nil {
		return false, err
	}
	var taken bool
	err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE email = $1)`, email).Scan(&taken)
	return taken, err
}

func (s *PGStore) SlugTaken(ctx context.Context, slug string) (bool, error) {
	var taken bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM tenants WHERE slug = $1)`, slug).Scan(&taken)
	return taken, err
}

func (s *PGStore) FindUserByID(ctx context.Context, tenantID, userID uuid.UUID) (User, error) {
	var u User
	err := db.WithTenantTx(ctx, s.pool, tenantID, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx,
			`SELECT id, tenant_id, name, COALESCE(phone, ''), COALESCE(email, ''), password_hash, role, active, number FROM users WHERE id = $1 AND tenant_id = $2`,
			userID, tenantID,
		).Scan(&u.ID, &u.TenantID, &u.Name, &u.Phone, &u.Email, &u.PasswordHash, &u.Role, &u.Active, &u.Number)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	return u, err
}

func (s *PGStore) CreateEmployee(ctx context.Context, tenantID uuid.UUID, name, phone, passwordHash string) (User, error) {
	var u User
	err := db.WithTenantTx(ctx, s.pool, tenantID, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx,
			`INSERT INTO users (tenant_id, name, phone, password_hash, role)
			 VALUES ($1, $2, $3, $4, 'employee')
			 RETURNING id, tenant_id, name, COALESCE(phone, ''), COALESCE(email, ''), password_hash, role, active, number`,
			tenantID, name, phone, passwordHash,
		).Scan(&u.ID, &u.TenantID, &u.Name, &u.Phone, &u.Email, &u.PasswordHash, &u.Role, &u.Active, &u.Number)
	})
	if err != nil {
		if isUniqueViolation(err) {
			return User{}, uniqueErr(err)
		}
		return User{}, err
	}
	return u, nil
}

func (s *PGStore) ListEmployees(ctx context.Context, tenantID uuid.UUID) ([]User, error) {
	out := []User{}
	err := db.WithTenantTx(ctx, s.pool, tenantID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx,
			`SELECT id, tenant_id, name, COALESCE(phone, ''), COALESCE(email, ''), role, active, number FROM users WHERE tenant_id = $1 AND removed_at IS NULL ORDER BY created_at ASC`,
			tenantID,
		)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var u User
			if err := rows.Scan(&u.ID, &u.TenantID, &u.Name, &u.Phone, &u.Email, &u.Role, &u.Active, &u.Number); err != nil {
				return err
			}
			out = append(out, u)
		}
		return rows.Err()
	})
	return out, err
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

// uniqueErr names the taken field from the unique index the insert hit.
func uniqueErr(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.ConstraintName == "users_phone_key" {
		return ErrPhoneExists
	}
	return ErrEmailExists
}

func NormalizeSlug(s string) string {
	return strings.ToLower(strings.TrimSpace(s))
}

// SignedInBefore reports whether a sign-in token issued at iat (Unix seconds) predates the user's last
// password change, so it must no longer be accepted (RequirePermissions, Refresh).
func (s *PGStore) SignedInBefore(ctx context.Context, tid, uid uuid.UUID, iat int64) (bool, error) {
	var changed *time.Time
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT password_changed_at FROM users WHERE tenant_id = $1 AND id = $2`, tid, uid).Scan(&changed)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil || changed == nil {
		return false, err
	}
	// Tokens carry whole seconds: one issued in the same second as the change is the new sign-in.
	return iat < changed.Unix(), nil
}

// PermissionsOf reads a team member's permissions.
func (s *PGStore) PermissionsOf(ctx context.Context, tid, uid uuid.UUID) ([]string, error) {
	perms, _, err := s.SignInOf(ctx, tid, uid, math.MaxInt64, false)
	return perms, err
}

// SignInOf reads a user's permissions and whether a sign-in issued at iat is stale: older than the last
// password change or, for a dashboard sign-in (web), than the latest sign-in (SignedInBefore and
// SignedInElsewhere). One read, as every signed-in request makes it.
func (s *PGStore) SignInOf(ctx context.Context, tid, uid uuid.UUID, iat int64, web bool) ([]string, bool, error) {
	var perms []string
	var status string
	var active, paid bool
	var changed, signedIn *time.Time
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT u.permissions, u.active, u.password_changed_at, u.signed_in_at, t.status, COALESCE(t.paid_until > NOW(), FALSE)
			FROM users u JOIN tenants t ON t.id = u.tenant_id WHERE u.tenant_id = $1 AND u.id = $2`, tid, uid).
			Scan(&perms, &active, &changed, &signedIn, &status, &paid)
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return nil, false, ErrMemberStopped
	case err != nil:
		return nil, false, err
	// Tokens carry whole seconds: one issued in the same second is the new sign-in.
	case changed != nil && iat < changed.Unix(), web && signedIn != nil && iat < signedIn.Unix():
		return nil, true, nil
	case !active:
		return nil, false, ErrMemberStopped
	case status != "active":
		return nil, false, ErrStoreSuspended
	case !paid:
		return perms, false, ErrSubscriptionEnded // the permissions too: the lock screen still works
	}
	return perms, false, nil
}

// SubscriptionOf reads when the store's free week or paid period ends and whether it is still in
// the free week (never paid), and whether the platform stopped it, for the dashboard's bar and stop screens.
func (s *PGStore) SubscriptionOf(ctx context.Context, tid uuid.UUID) (until *time.Time, trial, suspended bool, err error) {
	err = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT t.paid_until, `+db.OnTrial+`,
			t.status <> 'active' FROM tenants t WHERE t.id = $1`, tid).Scan(&until, &trial, &suspended)
	})
	return until, trial, suspended, err
}

// MarkSignedIn saves a new sign-in's time (its token's issue second): every sign-in made before it,
// on any other device, ends (owner 2026-12-11: one device per account).
func (s *PGStore) MarkSignedIn(ctx context.Context, tid, uid uuid.UUID, at time.Time) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE users SET signed_in_at = to_timestamp($3) WHERE tenant_id = $1 AND id = $2`, tid, uid, at.Unix())
		return err
	})
}

// SignedInElsewhere reports whether a dashboard sign-in issued at iat predates the account's latest
// dashboard sign-in, on this or another device (one device per account).
func (s *PGStore) SignedInElsewhere(ctx context.Context, tid, uid uuid.UUID, iat int64) (bool, error) {
	var at *time.Time
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT signed_in_at FROM users WHERE tenant_id = $1 AND id = $2`, tid, uid).Scan(&at)
	})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && at == nil) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return iat < at.Unix(), nil
}
