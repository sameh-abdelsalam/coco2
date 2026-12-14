package ads

import (
	"context"
	"crypto/rand"
	"errors"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// ErrNotFound is an unknown link; ErrNotReady a test for a platform not set up to send.
var (
	ErrNotFound = errors.New("not found")
	ErrNotReady = errors.New("platform not ready")
)

// Link is a short campaign link: cocoorders.com/api/v1/go/<code> opens URL (the store with the
// campaign fields) and counts the click.
type Link struct {
	ID          string     `json:"id"`
	Code        string     `json:"code"`
	Name        string     `json:"name"`
	URL         string     `json:"url"`
	Platform    string     `json:"platform"`
	Clicks      int        `json:"clicks"`
	LastClickAt *time.Time `json:"lastClickAt,omitempty"`
	CreatedAt   time.Time  `json:"createdAt"`
}

// codeAlphabet has no characters that read alike (as payment codes).
const codeAlphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

func newCode(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (string, error) {
	for try := 0; try < 8; try++ {
		b := make([]byte, 7)
		if _, err := rand.Read(b); err != nil {
			return "", err
		}
		code := make([]byte, len(b))
		for i, v := range b {
			code[i] = codeAlphabet[int(v)%len(codeAlphabet)]
		}
		tag, err := tx.Exec(ctx, `INSERT INTO ad_link_codes (code, tenant_id) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING`, string(code), tid)
		if err != nil {
			return "", err
		}
		if tag.RowsAffected() == 1 {
			return string(code), nil
		}
	}
	return "", errors.New("no free link code")
}

// ValidateLink returns the field messages of a new link.
func ValidateLink(name, target string) map[string]string {
	f := map[string]string{}
	if strings.TrimSpace(name) == "" || len([]rune(name)) > 120 {
		f["name"] = "اكتب اسمًا للرابط (120 حرفًا على الأكثر)."
	}
	u, err := url.Parse(strings.TrimSpace(target))
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || len(target) > 2000 {
		f["url"] = "اكتب رابطًا كاملًا يبدأ بالبادئة https://"
	}
	return f
}

// CreateLink saves a link with a new code.
func (s *Store) CreateLink(ctx context.Context, tid uuid.UUID, name, target, platform string) (Link, error) {
	var l Link
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		code, err := newCode(ctx, tx, tid)
		if err != nil {
			return err
		}
		return tx.QueryRow(ctx, `INSERT INTO ad_links (tenant_id, code, name, url, platform) VALUES ($1, $2, $3, $4, $5)
			RETURNING id::text, code, name, url, platform, clicks, last_click_at, created_at`, tid, code, strings.TrimSpace(name), strings.TrimSpace(target), platform).
			Scan(&l.ID, &l.Code, &l.Name, &l.URL, &l.Platform, &l.Clicks, &l.LastClickAt, &l.CreatedAt)
	})
	return l, err
}

// ListLinks returns the store's links, newest first.
func (s *Store) ListLinks(ctx context.Context, tid uuid.UUID) ([]Link, error) {
	out := []Link{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id::text, code, name, url, platform, clicks, last_click_at, created_at FROM ad_links WHERE tenant_id = $1 ORDER BY created_at DESC`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var l Link
			if err := rows.Scan(&l.ID, &l.Code, &l.Name, &l.URL, &l.Platform, &l.Clicks, &l.LastClickAt, &l.CreatedAt); err != nil {
				return err
			}
			out = append(out, l)
		}
		return rows.Err()
	})
	return out, err
}

// DeleteLink removes a link and frees its code.
func (s *Store) DeleteLink(ctx context.Context, tid uuid.UUID, id string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var code string
		err := tx.QueryRow(ctx, `DELETE FROM ad_links WHERE tenant_id = $1 AND id = coco_uuid($2) RETURNING code`, tid, id).Scan(&code)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `DELETE FROM ad_link_codes WHERE code = $1`, code)
		return err
	})
}

// Click counts a click and returns where the link goes. Only a missing code or link is ErrNotFound;
// a database failure is returned as itself, never as a missing link.
func (s *Store) Click(ctx context.Context, code string) (string, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	var tid uuid.UUID
	if err := s.pool.QueryRow(ctx, `SELECT tenant_id FROM ad_link_codes WHERE code = $1`, code).Scan(&tid); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrNotFound
		}
		return "", err
	}
	var target string
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `UPDATE ad_links SET clicks = clicks + 1, last_click_at = NOW() WHERE tenant_id = $1 AND code = $2 RETURNING url`, tid, code).Scan(&target)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	return target, err
}

// OwnDomain is the store's own domain, or "" when it has none.
func (s *Store) OwnDomain(ctx context.Context, tid uuid.UUID) (string, error) {
	var d string
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `SELECT domain FROM store_domains WHERE tenant_id = $1 AND status = 'active' AND NOT away`, tid).Scan(&d)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	})
	return d, err
}

// Slug is the store's link name, which is also its subdomain.
func (s *Store) Slug(ctx context.Context, tid uuid.UUID) (string, error) {
	var slug string
	err := s.pool.QueryRow(ctx, `SELECT slug FROM tenants WHERE id = $1`, tid).Scan(&slug)
	return slug, err
}
