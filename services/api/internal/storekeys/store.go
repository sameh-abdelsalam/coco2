// Package storekeys connects any store, written in any language, to CoCo Orders (storefront plan S1).
// A store calls the storefront API with a key in the X-Store-Key header:
//   - the public key (pk_live_...) is safe in a browser; browsers may use it only from the store's
//     allowed web addresses (CORS);
//   - a secret key (sk_live_...) is for a store's own server only; it is refused from a browser.
//
// Keys carry the tenant id because every table is behind tenant row security. Only the SHA-256 of
// a key is compared; the public key is also kept as is so the dashboard can show it again.
package storekeys

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
)

// Kind of a key: public (browser) or secret (store server).
type Kind string

const (
	Public Kind = "public"
	Secret Kind = "secret"
)

var prefixes = map[Kind]string{Public: "pk_live_", Secret: "sk_live_"}

// ErrInvalidKey is returned for a key that is malformed, unknown or revoked.
var ErrInvalidKey = errors.New("invalid store key")

// ErrBadHost is returned for an allowed address that is not a host name (with an optional port).
var ErrBadHost = errors.New("invalid host")

// Key is one key as the dashboard lists it. Display is the whole public key, or the start of a
// secret key so the owner can recognize it.
type Key struct {
	ID         uuid.UUID  `json:"id"`
	Kind       Kind       `json:"kind"`
	Name       string     `json:"name"`
	Display    string     `json:"display"`
	CreatedAt  time.Time  `json:"createdAt"`
	LastUsedAt *time.Time `json:"lastUsedAt"`
}

// Connection is what the dashboard's store connection screen shows.
type Connection struct {
	PublicKey  Key      `json:"publicKey"`
	SecretKeys []Key    `json:"secretKeys"`
	Origins    []string `json:"origins"`
}

// Caller is the store recognized from a key.
type Caller struct {
	TenantID uuid.UUID
	Kind     Kind
	Origins  []string
}

type Store struct {
	pool *pgxpool.Pool
	// platformHosts serve every store (cocoorders.com/store/<slug>), so their browser calls are
	// accepted for any store, on top of the store's own addresses.
	platformHosts []string
	// subBase opens every store at <slug>.<subBase> too; "" turns subdomains off.
	subBase string
}

func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// ServeSubdomains opens every store at <slug>.<base> as well.
func (s *Store) ServeSubdomains(base string) { s.subBase = strings.ToLower(base) }

// AllowPlatform adds the platform's own store address(es) to every store's allowed addresses.
func (s *Store) AllowPlatform(hosts ...string) {
	for _, h := range hosts {
		if n, err := NormalizeHost(h); err == nil && n != "" {
			s.platformHosts = append(s.platformHosts, n)
		}
	}
}

// PublicStore is what the platform store needs to open a store from its link name.
type PublicStore struct {
	Name      string `json:"name"`
	Slug      string `json:"slug"`
	PublicKey string `json:"publicKey"`
}

// ByHost finds the active store whose own domain is this host (with or without www), for a store
// opened at https://<domain>/ (custom domains, migration 0032).
func (s *Store) ByHost(ctx context.Context, host string) (PublicStore, error) {
	h := auth.CleanHost(host)
	if slug, ok := auth.SubdomainSlug(h, s.subBase); ok {
		return s.BySlug(ctx, slug)
	}
	var tid uuid.UUID
	p := PublicStore{}
	var state string
	err := s.pool.QueryRow(ctx, `SELECT t.id, t.name, t.slug, `+db.StoreState+` FROM store_domains d JOIN tenants t ON t.id = d.tenant_id
		WHERE d.status IN ('active', 'ready') AND t.status = 'active' AND (d.domain = $1 OR (d.with_www AND d.domain = $2))
		ORDER BY d.domain = $1 DESC LIMIT 1`, h, strings.TrimPrefix(h, "www.")).Scan(&tid, &p.Name, &p.Slug, &state)
	if errors.Is(err, pgx.ErrNoRows) {
		return PublicStore{}, ErrStoreNotFound
	}
	if err != nil {
		return PublicStore{}, err
	}
	if err := stateErr(state); err != nil {
		return PublicStore{}, err
	}
	c, err := s.Connection(ctx, tid)
	if err != nil {
		return PublicStore{}, err
	}
	p.PublicKey = c.PublicKey.Display
	return p, nil
}

// ErrStoreNotFound is a link name that is no active store.
var ErrStoreNotFound = errors.New("store not found")

// ErrStorePaused: the store's subscription ended unpaid in the last 3 days (db.StoreState); after
// that the store is not found at all.
var ErrStorePaused = errors.New("store paused")

// stateErr turns a db.StoreState value into the answer: open passes, paused stops, closed is gone.
func stateErr(state string) error {
	switch state {
	case "open":
		return nil
	case "paused":
		return ErrStorePaused
	}
	return ErrStoreNotFound
}

// BySlug finds an active store by its link name and returns its public key, making the key the
// first time (a public key is safe to show; it only opens the store's public routes).
func (s *Store) BySlug(ctx context.Context, slug string) (PublicStore, error) {
	var tid uuid.UUID
	p := PublicStore{}
	var state string
	err := s.pool.QueryRow(ctx, `SELECT t.id, t.name, t.slug, `+db.StoreState+` FROM tenants t WHERE t.slug = $1 AND t.status = 'active'`,
		strings.ToLower(strings.TrimSpace(slug))).Scan(&tid, &p.Name, &p.Slug, &state)
	if errors.Is(err, pgx.ErrNoRows) {
		return PublicStore{}, ErrStoreNotFound
	}
	if err != nil {
		return PublicStore{}, err
	}
	if err := stateErr(state); err != nil {
		return PublicStore{}, err
	}
	c, err := s.Connection(ctx, tid)
	if err != nil {
		return PublicStore{}, err
	}
	p.PublicKey = c.PublicKey.Display
	return p, nil
}

func hash(key string) []byte {
	h := sha256.Sum256([]byte(key))
	return h[:]
}

// newKey makes <prefix><tenant id without dashes>_<32 random bytes>.
func newKey(kind Kind, tid uuid.UUID) (string, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	return prefixes[kind] + strings.ReplaceAll(tid.String(), "-", "") + "_" + base64.RawURLEncoding.EncodeToString(raw), nil
}

// tenantOf reads the tenant id and kind from a key without touching the database.
func tenantOf(key string) (uuid.UUID, Kind, bool) {
	for kind, p := range prefixes {
		if !strings.HasPrefix(key, p) {
			continue
		}
		rest := strings.TrimPrefix(key, p)
		tid, secret, ok := strings.Cut(rest, "_")
		if !ok || len(tid) != 32 || len(secret) < 20 {
			return uuid.Nil, "", false
		}
		id, err := uuid.Parse(tid)
		return id, kind, err == nil
	}
	return uuid.Nil, "", false
}

func insertKey(ctx context.Context, tx pgx.Tx, tid uuid.UUID, kind Kind, name string) (Key, string, error) {
	full, err := newKey(kind, tid)
	if err != nil {
		return Key{}, "", err
	}
	display := full
	if kind == Secret {
		display = full[:len(prefixes[Secret])+8] + "..."
	}
	k := Key{Kind: kind, Name: strings.TrimSpace(name), Display: display}
	err = tx.QueryRow(ctx, `INSERT INTO store_keys (tenant_id, kind, name, display, secret_hash) VALUES ($1, $2, $3, $4, $5)
		RETURNING id, created_at`, tid, kind, k.Name, display, hash(full)).Scan(&k.ID, &k.CreatedAt)
	return k, full, err
}

// Connection returns the store's keys and allowed addresses, making the public key the first time.
func (s *Store) Connection(ctx context.Context, tid uuid.UUID) (Connection, error) {
	var c Connection
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := readKeys(ctx, tx, tid, &c); err != nil {
			return err
		}
		if c.PublicKey.ID == uuid.Nil {
			// One maker at a time: two first views at once must not each make a public key. Only then:
			// taken on every view it made all visitors of a store enter one by one (crowd test 2026-12-26).
			if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('storekeys:' || $1::text))`, tid); err != nil {
				return err
			}
			if err := readKeys(ctx, tx, tid, &c); err != nil {
				return err
			}
		}
		if c.PublicKey.ID == uuid.Nil {
			var err error
			if c.PublicKey, _, err = insertKey(ctx, tx, tid, Public, ""); err != nil {
				return err
			}
		}
		var err error
		c.Origins, err = origins(ctx, tx, tid)
		return err
	})
	return c, err
}

func readKeys(ctx context.Context, tx pgx.Tx, tid uuid.UUID, c *Connection) error {
	*c = Connection{SecretKeys: []Key{}, Origins: []string{}}
	rows, err := tx.Query(ctx, `SELECT id, kind, name, display, created_at, last_used_at FROM store_keys
		WHERE tenant_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC`, tid)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var k Key
		if err := rows.Scan(&k.ID, &k.Kind, &k.Name, &k.Display, &k.CreatedAt, &k.LastUsedAt); err != nil {
			return err
		}
		if k.Kind == Public {
			if c.PublicKey.ID == uuid.Nil {
				c.PublicKey = k
			}
		} else {
			c.SecretKeys = append(c.SecretKeys, k)
		}
	}
	return rows.Err()
}

// RotatePublic stops the current public key at once and makes a new one.
func (s *Store) RotatePublic(ctx context.Context, tid uuid.UUID) (Key, error) {
	var k Key
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('storekeys:' || $1::text))`, tid); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE store_keys SET revoked_at = NOW() WHERE tenant_id = $1 AND kind = 'public' AND revoked_at IS NULL`, tid); err != nil {
			return err
		}
		var err error
		k, _, err = insertKey(ctx, tx, tid, Public, "")
		return err
	})
	return k, err
}

// CreateSecret makes a secret key and returns it whole; it is never shown again.
func (s *Store) CreateSecret(ctx context.Context, tid uuid.UUID, name string) (Key, string, error) {
	var k Key
	var full string
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		k, full, err = insertKey(ctx, tx, tid, Secret, name)
		return err
	})
	return k, full, err
}

// RevokeSecret stops a secret key at once. It returns false when there is no such live key.
func (s *Store) RevokeSecret(ctx context.Context, tid, id uuid.UUID) (bool, error) {
	var n int64
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE store_keys SET revoked_at = NOW() WHERE tenant_id = $1 AND id = $2 AND kind = 'secret' AND revoked_at IS NULL`, tid, id)
		n = tag.RowsAffected()
		return err
	})
	return n > 0, err
}

var hostRe = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:[0-9]{1,5})?$`)

// NormalizeHost turns what the owner typed (https://www.MyStore.com/shop) into mystore.com.
// "www." is dropped because both forms are allowed (Allowed).
func NormalizeHost(in string) (string, error) {
	h := strings.ToLower(strings.TrimSpace(in))
	h = strings.TrimPrefix(strings.TrimPrefix(h, "https://"), "http://")
	if i := strings.IndexAny(h, "/?#"); i >= 0 {
		h = h[:i]
	}
	h = strings.TrimPrefix(strings.TrimSuffix(h, "."), "www.")
	if h == "" || len(h) > 253 || strings.Contains(h, "@") || !hostRe.MatchString(h) {
		return "", ErrBadHost
	}
	for _, label := range strings.Split(strings.Split(h, ":")[0], ".") {
		if len(label) > 63 {
			return "", ErrBadHost
		}
	}
	if i := strings.LastIndex(h, ":"); i >= 0 {
		if port, err := strconv.Atoi(h[i+1:]); err != nil || port < 1 || port > 65535 {
			return "", ErrBadHost
		}
	}
	return h, nil
}

// SetOrigins replaces the store's allowed addresses. It returns ErrBadHost with the bad entry.
func (s *Store) SetOrigins(ctx context.Context, tid uuid.UUID, list []string) ([]string, error) {
	clean := []string{}
	seen := map[string]bool{}
	for _, in := range list {
		if strings.TrimSpace(in) == "" {
			continue
		}
		h, err := NormalizeHost(in)
		if err != nil {
			return nil, err
		}
		if !seen[h] {
			seen[h] = true
			clean = append(clean, h)
		}
	}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM store_origins WHERE tenant_id = $1`, tid); err != nil {
			return err
		}
		for _, h := range clean {
			if _, err := tx.Exec(ctx, `INSERT INTO store_origins (tenant_id, host) VALUES ($1, $2)`, tid, h); err != nil {
				return err
			}
		}
		return nil
	})
	return clean, err
}

func origins(ctx context.Context, tx pgx.Tx, tid uuid.UUID) ([]string, error) {
	out := []string{}
	rows, err := tx.Query(ctx, `SELECT host FROM store_origins WHERE tenant_id = $1 ORDER BY created_at, host`, tid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var h string
		if err := rows.Scan(&h); err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}

// Verify recognizes the store from a key. It returns ErrInvalidKey for a wrong or revoked key,
// and for the key of a store that is no longer active, like the slug and domain lookups (A38).
func (s *Store) Verify(ctx context.Context, key string) (Caller, error) {
	tid, kind, ok := tenantOf(key)
	if !ok {
		return Caller{}, ErrInvalidKey
	}
	c := Caller{TenantID: tid, Kind: kind}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var id uuid.UUID
		var state string
		err := tx.QueryRow(ctx, `SELECT k.id, `+db.StoreState+` FROM store_keys k JOIN tenants t ON t.id = k.tenant_id
			WHERE k.tenant_id = $1 AND k.kind = $2 AND k.secret_hash = $3 AND k.revoked_at IS NULL AND t.status = 'active'`,
			tid, kind, hash(key)).Scan(&id, &state)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrInvalidKey
		}
		if err != nil {
			return err
		}
		if err := stateErr(state); err != nil {
			return err // a right key of a stopped store: not counted as a wrong key
		}
		// Used at most once a minute, so a busy store does not write on every request.
		if _, err := tx.Exec(ctx, `UPDATE store_keys SET last_used_at = NOW() WHERE tenant_id = $1 AND id = $2
			AND (last_used_at IS NULL OR last_used_at < NOW() - INTERVAL '1 minute')`, tid, id); err != nil {
			return err
		}
		c.Origins, err = origins(ctx, tx, tid)
		if err != nil {
			return err
		}
		c.Origins = append(c.Origins, s.platformHosts...)
		if s.subBase != "" {
			var slug string
			if err := tx.QueryRow(ctx, `SELECT slug FROM tenants WHERE id = $1`, tid).Scan(&slug); err != nil {
				return err
			}
			c.Origins = append(c.Origins, slug+"."+s.subBase)
		}
		// The store's own domain once it works (store_domains, migration 0032); www is allowed with it.
		var domain string
		err = tx.QueryRow(ctx, `SELECT domain FROM store_domains WHERE tenant_id = $1 AND status IN ('active', 'ready')`, tid).Scan(&domain)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err == nil {
			c.Origins = append(c.Origins, domain)
		}
		return err
	})
	return c, err
}

// StoreInfo is the little a key test answers: which store the key belongs to.
type StoreInfo struct {
	Name string `json:"name"`
	Slug string `json:"slug"`
}

// Info returns the store's name and link name (the tenants table has no row security).
func (s *Store) Info(ctx context.Context, tid uuid.UUID) (StoreInfo, error) {
	var i StoreInfo
	err := s.pool.QueryRow(ctx, `SELECT name, slug FROM tenants WHERE id = $1`, tid).Scan(&i.Name, &i.Slug)
	return i, err
}

// PausedMsg is what a customer sees on a stopped store.
const PausedMsg = "المتجر متوقف مؤقتًا. يمكن الطلب منه مرة أخرى قريبًا."
