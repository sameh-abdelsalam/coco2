package auth

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/db"
)

var (
	ErrEmailExists = errors.New("البريد الإلكتروني مسجّل بالفعل.")
	ErrSlugExists  = errors.New("رابط المتجر مستخدم بالفعل.")
	ErrNotFound    = errors.New("غير موجود.")
)

// User represents a tenant member (owner or employee).
type User struct {
	ID           uuid.UUID `json:"id"`
	TenantID     uuid.UUID `json:"tenantId"`
	Name         string    `json:"name"`
	Email        string    `json:"email"`
	PasswordHash string    `json:"-"`
	Role         string    `json:"role"`
	Active       bool      `json:"active"`
	Number       string    `json:"number"` // EM-101 (migration 0021)
}

// Store defines persistence operations for auth and tenants.
type Store interface {
	RegisterTenantAndOwner(ctx context.Context, storeName, storeSlug, ownerName, email, passwordHash string) (User, error)
	FindUserByEmail(ctx context.Context, email string) (User, error)
	// SlugTaken reports whether a store already uses this link.
	SlugTaken(ctx context.Context, slug string) (bool, error)
	FindUserByID(ctx context.Context, tenantID, userID uuid.UUID) (User, error)
	CreateEmployee(ctx context.Context, tenantID uuid.UUID, name, email, passwordHash string) (User, error)
	ListEmployees(ctx context.Context, tenantID uuid.UUID) ([]User, error)
	GetOwnerPinHash(ctx context.Context, tenantID uuid.UUID) (string, error)
	SetOwnerPinHash(ctx context.Context, tenantID uuid.UUID, pinHash string) error
}

// PGStore implements Store on PostgreSQL with tenant RLS.
type PGStore struct {
	pool *pgxpool.Pool
}

func NewPGStore(pool *pgxpool.Pool) *PGStore {
	return &PGStore{pool: pool}
}

func (s *PGStore) RegisterTenantAndOwner(ctx context.Context, storeName, storeSlug, ownerName, email, passwordHash string) (User, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var tenantID uuid.UUID
	err = tx.QueryRow(ctx,
		`INSERT INTO tenants (slug, name) VALUES ($1, $2) RETURNING id`,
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
		`INSERT INTO users (tenant_id, name, email, password_hash, role)
		 VALUES ($1, $2, $3, $4, 'owner')
		 RETURNING id, tenant_id, name, email, password_hash, role, active, number`,
		tenantID, ownerName, email, passwordHash,
	).Scan(&u.ID, &u.TenantID, &u.Name, &u.Email, &u.PasswordHash, &u.Role, &u.Active, &u.Number)
	if err != nil {
		if isUniqueViolation(err) {
			return User{}, ErrEmailExists
		}
		return User{}, err
	}

	storeJSON := fmt.Sprintf(`{"active":true,"name":%q,"link":"kokoorders.online/%s"}`, storeName, storeSlug)
	if _, err := tx.Exec(ctx,
		`INSERT INTO store_settings (tenant_id, store) VALUES ($1, $2::jsonb)`,
		tenantID, storeJSON,
	); err != nil {
		return User{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return User{}, err
	}
	return u, nil
}

func (s *PGStore) FindUserByEmail(ctx context.Context, email string) (User, error) {
	// Login finds the tenant from the email, before any tenant is known. Row-level security is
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
		`SELECT id, tenant_id, name, email, password_hash, role, active, number FROM users WHERE email = $1`,
		email,
	).Scan(&u.ID, &u.TenantID, &u.Name, &u.Email, &u.PasswordHash, &u.Role, &u.Active, &u.Number)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	return u, err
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
			`SELECT id, tenant_id, name, email, password_hash, role, active, number FROM users WHERE id = $1 AND tenant_id = $2`,
			userID, tenantID,
		).Scan(&u.ID, &u.TenantID, &u.Name, &u.Email, &u.PasswordHash, &u.Role, &u.Active, &u.Number)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	return u, err
}

func (s *PGStore) CreateEmployee(ctx context.Context, tenantID uuid.UUID, name, email, passwordHash string) (User, error) {
	var u User
	err := db.WithTenantTx(ctx, s.pool, tenantID, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx,
			`INSERT INTO users (tenant_id, name, email, password_hash, role)
			 VALUES ($1, $2, $3, $4, 'employee')
			 RETURNING id, tenant_id, name, email, password_hash, role, active, number`,
			tenantID, name, email, passwordHash,
		).Scan(&u.ID, &u.TenantID, &u.Name, &u.Email, &u.PasswordHash, &u.Role, &u.Active, &u.Number)
	})
	if err != nil {
		if isUniqueViolation(err) {
			return User{}, ErrEmailExists
		}
		return User{}, err
	}
	return u, nil
}

func (s *PGStore) ListEmployees(ctx context.Context, tenantID uuid.UUID) ([]User, error) {
	var out []User
	err := db.WithTenantTx(ctx, s.pool, tenantID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx,
			`SELECT id, tenant_id, name, email, role, active, number FROM users WHERE tenant_id = $1 ORDER BY created_at ASC`,
			tenantID,
		)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var u User
			if err := rows.Scan(&u.ID, &u.TenantID, &u.Name, &u.Email, &u.Role, &u.Active, &u.Number); err != nil {
				return err
			}
			out = append(out, u)
		}
		return rows.Err()
	})
	return out, err
}

func (s *PGStore) GetOwnerPinHash(ctx context.Context, tenantID uuid.UUID) (string, error) {
	var hash string
	err := db.WithTenantTx(ctx, s.pool, tenantID, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT owner_pin_hash FROM store_settings WHERE tenant_id = $1`, tenantID).Scan(&hash)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return hash, err
}

func (s *PGStore) SetOwnerPinHash(ctx context.Context, tenantID uuid.UUID, pinHash string) error {
	return db.WithTenantTx(ctx, s.pool, tenantID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx,
			`UPDATE store_settings SET owner_pin_hash = $1, updated_at = NOW() WHERE tenant_id = $2`,
			pinHash, tenantID,
		)
		return err
	})
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func NormalizeSlug(s string) string {
	return strings.ToLower(strings.TrimSpace(s))
}
