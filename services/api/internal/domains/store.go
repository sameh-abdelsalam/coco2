package domains

import (
	"context"
	"crypto"
	"crypto/x509"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
)

// Store keeps the domains, the HTTP check answers and the ACME account in PostgreSQL. These are
// platform tables (like tenants): every query names the store itself.
type Store struct {
	pool *pgxpool.Pool
	seal *sealer
	// subBase opens every store at <slug>.<subBase> too; "" turns subdomains off.
	subBase string
}

// ServeSubdomains opens every store at <slug>.<base> as well (robots and sitemap).
func (s *Store) ServeSubdomains(base string) { s.subBase = strings.ToLower(base) }

// NewStore needs APP_SECRET to seal the private keys.
func NewStore(pool *pgxpool.Pool, appSecret string) (*Store, error) {
	s, err := newSealer(appSecret)
	if err != nil {
		return nil, err
	}
	return &Store{pool: pool, seal: s}, nil
}

// row is a domain as stored, with what the worker needs.
type row struct {
	TenantID      uuid.UUID
	Domain        string
	Status        string
	Message       string
	WithWWW       bool
	Attempts      int
	NextCheckAt   time.Time
	CheckedAt     *time.Time
	CertPEM       string
	KeySealed     []byte
	CertExpiresAt *time.Time
	UpdatedAt     time.Time
	Order         *PendingOrder // waiting for its TXT records (acme.go)
	Away          bool          // active, but its record no longer points at the platform
}

const rowColumns = `tenant_id, domain, status, message, with_www, attempts, next_check_at, checked_at,
	cert_pem, key_sealed, cert_expires_at, updated_at, dns_order, away`

func scanRow(r pgx.Row) (row, error) {
	var d row
	err := r.Scan(&d.TenantID, &d.Domain, &d.Status, &d.Message, &d.WithWWW, &d.Attempts, &d.NextCheckAt, &d.CheckedAt,
		&d.CertPEM, &d.KeySealed, &d.CertExpiresAt, &d.UpdatedAt, &d.Order, &d.Away)
	return d, err
}

func (r row) public() Domain {
	return Domain{Domain: r.Domain, Status: r.Status, Message: r.Message, WithWWW: r.WithWWW, CheckedAt: r.CheckedAt,
		NextCheckAt: r.NextCheckAt, CertExpiresAt: r.CertExpiresAt}
}

func (s *Store) get(ctx context.Context, tid uuid.UUID) (row, error) {
	d, err := scanRow(s.pool.QueryRow(ctx, `SELECT `+rowColumns+` FROM store_domains WHERE tenant_id = $1`, tid))
	if errors.Is(err, pgx.ErrNoRows) {
		return row{}, ErrNotFound
	}
	return d, err
}

// set saves the store's domain. A new domain starts again from the DNS check (the old certificate
// is dropped); saving the same domain only asks for a check now.
func (s *Store) set(ctx context.Context, tid uuid.UUID, domain string, withWWW bool) (row, error) {
	d, err := scanRow(s.pool.QueryRow(ctx, `
		INSERT INTO store_domains (tenant_id, domain, with_www) VALUES ($1, $2, $3)
		ON CONFLICT (tenant_id) DO UPDATE SET
			status = CASE WHEN store_domains.domain = EXCLUDED.domain AND (store_domains.with_www = EXCLUDED.with_www OR store_domains.status <> 'ready')
				THEN store_domains.status ELSE 'pending' END,
			away = store_domains.away AND store_domains.domain = EXCLUDED.domain,
			dns_order = CASE WHEN store_domains.domain = EXCLUDED.domain AND store_domains.with_www = EXCLUDED.with_www THEN store_domains.dns_order ELSE NULL END,
			message = CASE WHEN store_domains.domain = EXCLUDED.domain THEN store_domains.message ELSE '' END,
			cert_pem = CASE WHEN store_domains.domain = EXCLUDED.domain THEN store_domains.cert_pem ELSE '' END,
			key_sealed = CASE WHEN store_domains.domain = EXCLUDED.domain THEN store_domains.key_sealed ELSE NULL END,
			cert_expires_at = CASE WHEN store_domains.domain = EXCLUDED.domain THEN store_domains.cert_expires_at ELSE NULL END,
			domain = EXCLUDED.domain, with_www = EXCLUDED.with_www,
			attempts = 0, next_check_at = NOW(), updated_at = NOW()
		RETURNING `+rowColumns, tid, domain, withWWW))
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return row{}, ErrTaken
	}
	return d, err
}

func (s *Store) delete(ctx context.Context, tid uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM store_domains WHERE tenant_id = $1`, tid)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

// claimDue takes up to n domains whose check is due and moves their next check ten minutes on,
// so two workers never work on the same domain; the result of the check sets the real time.
func (s *Store) claimDue(ctx context.Context, n int) ([]row, error) {
	rows, err := s.pool.Query(ctx, `
		UPDATE store_domains SET next_check_at = NOW() + INTERVAL '10 minutes'
		WHERE tenant_id IN (SELECT tenant_id FROM store_domains WHERE next_check_at <= NOW()
			ORDER BY next_check_at LIMIT $1 FOR UPDATE SKIP LOCKED)
		RETURNING `+rowColumns, n)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (row, error) { return scanRow(r) })
}

// result is what one check decided.
type result struct {
	Status    string
	Message   string
	Attempts  int
	Next      time.Time
	Away      bool   // an active domain's record stopped pointing at the platform
	CertPEM   []byte // set when a new certificate was made
	KeyPEM    []byte
	ExpiresAt time.Time
}

// saveResult writes a check's result, unless the merchant changed or removed the domain (or its
// www option, which the result and its certificate were computed without) meanwhile.
func (s *Store) saveResult(ctx context.Context, d row, res result) error {
	if res.CertPEM != nil {
		sealed, err := s.seal.seal(d.Domain, res.KeyPEM)
		if err != nil {
			return err
		}
		return s.write(ctx, d, res, `UPDATE store_domains SET status = $3, message = $4, attempts = $5, next_check_at = $6,
			checked_at = NOW(), cert_pem = $7, key_sealed = $8, cert_expires_at = $9, dns_order = NULL, away = $11, updated_at = NOW()
			WHERE tenant_id = $1 AND domain = $2 AND with_www = $10`, d.TenantID, d.Domain, res.Status, res.Message,
			res.Attempts, res.Next, string(res.CertPEM), sealed, res.ExpiresAt, d.WithWWW, res.Away)
	}
	return s.write(ctx, d, res, `UPDATE store_domains SET status = $3, message = $4, attempts = $5, next_check_at = $6,
		checked_at = NOW(), away = $8, updated_at = NOW() WHERE tenant_id = $1 AND domain = $2 AND with_www = $7`,
		d.TenantID, d.Domain, res.Status, res.Message, res.Attempts, res.Next, d.WithWWW, res.Away)
}

// write runs the update and tells its problem together, so neither is ever saved without the other.
func (s *Store) write(ctx context.Context, d row, res result, sql string, args ...any) error {
	err := db.WithTenantTx(ctx, s.pool, d.TenantID, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, sql, args...)
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		return tellProblem(ctx, tx, d, res)
	})
	changedDomain(d, err)
	return err
}

// tellProblem notifies the merchant when the domain gets into a problem: its certificate could not be
// made, or the store runs on it but something is wrong (record moved, www missing, renewal failed).
// Waiting for a record the merchant was just asked to add is not one. Once a day for the same words.
func tellProblem(ctx context.Context, tx pgx.Tx, d row, res result) error {
	problem := res.Message != "" && (res.Status == StatusFailed || res.Status == StatusActive)
	if !problem || (res.Status == d.Status && res.Message == d.Message) {
		return nil
	}
	return notify.AddInTx(ctx, tx, d.TenantID, notify.KindDomain, "مشكلة في الدومين "+d.Domain, res.Message, "/settings/store?step=link",
		"domain:"+d.Domain+":"+time.Now().UTC().Format(time.DateOnly)+":"+res.Message)
}

// saveOrder keeps the open certificate order, so the merchant sees its TXT records (nil drops it).
func (s *Store) saveOrder(ctx context.Context, d row, o *PendingOrder) error {
	_, err := s.pool.Exec(ctx, `UPDATE store_domains SET dns_order = $4, updated_at = NOW()
		WHERE tenant_id = $1 AND domain = $2 AND with_www = $3`, d.TenantID, d.Domain, d.WithWWW, o)
	return err
}

// markIssuing shows "issuing" while the certificate is being made.
func (s *Store) markIssuing(ctx context.Context, d row) error {
	_, err := s.pool.Exec(ctx, `UPDATE store_domains SET status = 'issuing', message = '', updated_at = NOW()
		WHERE tenant_id = $1 AND domain = $2 AND with_www = $3 AND status <> 'active'`, d.TenantID, d.Domain, d.WithWWW)
	changedDomain(d, err)
	return err
}

// changedDomain tells the merchant's open domain page that the check moved on.
func changedDomain(d row, err error) {
	if err == nil {
		events.Publish(d.TenantID, "domain.changed", nil)
	}
}

// withCerts lists the domains that have a certificate, changed after `since` (zero time: all).
func (s *Store) withCerts(ctx context.Context, since time.Time) ([]row, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+rowColumns+` FROM store_domains
		WHERE cert_pem <> '' AND updated_at > $1 ORDER BY updated_at`, since)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (row, error) { return scanRow(r) })
}

// keyPEM opens a domain's sealed private key.
func (s *Store) keyPEM(d row) ([]byte, error) { return s.seal.open(d.Domain, d.KeySealed) }

// ByHost finds the store that opens at this host (its platform address or its own domain).
func (s *Store) ByHost(ctx context.Context, host string) (uuid.UUID, error) {
	tid, _, err := s.Main(ctx, host)
	return tid, err
}

// Main finds the store that opens at this host, and the store's own domain when it works and
// still points here ("" otherwise): the address search engines should know the store by. Both
// forms a host can take (with and without www) are compared against the column itself, so each arm
// answers from the domain's unique index; an OR on 'www.' || d.domain cannot use it and would read
// every row on each store page. When the exact host and another store's www form both match, the
// exact one wins. A ready domain opens too: its certificate proves the merchant owns it, and the
// store must work the moment the record changes, before the next check.
func (s *Store) Main(ctx context.Context, host string) (tid uuid.UUID, domain string, err error) {
	host = auth.CleanHost(host)
	if slug, ok := auth.SubdomainSlug(host, s.subBase); ok {
		err = s.pool.QueryRow(ctx, `SELECT t.id, COALESCE(d.domain::text, '') FROM tenants t
			LEFT JOIN store_domains d ON d.tenant_id = t.id AND d.status = 'active' AND NOT d.away
			WHERE t.slug = $1 AND t.status = 'active' AND `+db.StoreState+` <> 'closed'`, slug).Scan(&tid, &domain)
	} else {
		err = s.pool.QueryRow(ctx, `SELECT d.tenant_id, CASE WHEN d.status = 'active' THEN d.domain::text ELSE '' END
			FROM store_domains d JOIN tenants t ON t.id = d.tenant_id
			WHERE d.status IN ('active', 'ready') AND t.status = 'active' AND `+db.StoreState+` <> 'closed'
				AND (d.domain = $1 OR (d.with_www AND d.domain = $2))
			ORDER BY d.domain = $1 DESC LIMIT 1`, host, strings.TrimPrefix(host, "www.")).Scan(&tid, &domain)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, "", ErrNotFound
	}
	return tid, domain, err
}

// PutChallenge keeps an HTTP check answer for ten minutes.
func (s *Store) PutChallenge(ctx context.Context, token, keyAuth string) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO acme_challenges (token, key_auth, expires_at) VALUES ($1, $2, NOW() + INTERVAL '10 minutes')
		ON CONFLICT (token) DO UPDATE SET key_auth = EXCLUDED.key_auth, expires_at = EXCLUDED.expires_at`, token, keyAuth)
	if err == nil {
		_, err = s.pool.Exec(ctx, `DELETE FROM acme_challenges WHERE expires_at < NOW()`)
	}
	return err
}

func (s *Store) DeleteChallenge(ctx context.Context, token string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM acme_challenges WHERE token = $1`, token)
	return err
}

// Challenge returns the answer for a token, or ErrNotFound.
func (s *Store) Challenge(ctx context.Context, token string) (string, error) {
	var v string
	err := s.pool.QueryRow(ctx, `SELECT key_auth FROM acme_challenges WHERE token = $1 AND expires_at > NOW()`, token).Scan(&v)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	return v, err
}

// AccountKey returns the platform's ACME account key, making it the first time.
func (s *Store) AccountKey(ctx context.Context) (crypto.Signer, error) {
	var sealed []byte
	err := s.pool.QueryRow(ctx, `SELECT key_sealed FROM acme_account WHERE id = 1`).Scan(&sealed)
	if errors.Is(err, pgx.ErrNoRows) {
		key, der, err := newAccountKey()
		if err != nil {
			return nil, err
		}
		enc, err := s.seal.seal("acme-account", der)
		if err != nil {
			return nil, err
		}
		if _, err := s.pool.Exec(ctx, `INSERT INTO acme_account (id, key_sealed) VALUES (1, $1) ON CONFLICT (id) DO NOTHING`, enc); err != nil {
			return nil, err
		}
		if err := s.pool.QueryRow(ctx, `SELECT key_sealed FROM acme_account WHERE id = 1`).Scan(&sealed); err != nil {
			return nil, err
		}
		if string(sealed) == string(enc) {
			return key, nil
		}
	} else if err != nil {
		return nil, err
	}
	der, err := s.seal.open("acme-account", sealed)
	if err != nil {
		return nil, err
	}
	return x509.ParseECPrivateKey(der)
}
