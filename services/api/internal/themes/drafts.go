package themes

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
)

// Drafts (owner 2026-12-08): an AI tool never changes the live store. It saves a draft; the merchant
// opens it through a secret preview link with the store's real data, then publishes or discards
// it. Publishing keeps the replaced design as 'previous' so one click brings it back.

// PreviewFor is how long a preview link works after the draft is saved or the link renewed.
const PreviewFor = 24 * time.Hour

// ErrNoDraft: there is no draft (or no previous design) to act on.
var ErrNoDraft = errors.New("no draft")

// Draft is a saved draft with its preview link's token.
type Draft struct {
	Design
	PreviewToken string    `json:"previewToken"`
	PreviewUntil time.Time `json:"previewUntil"`
	SavedAt      time.Time `json:"savedAt"`
}

func newPreviewToken() string {
	b := make([]byte, 24)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

// SaveDraft replaces the store's draft (the caller validated it) with a fresh preview link.
func (s *Designs) SaveDraft(ctx context.Context, tid uuid.UUID, d Design) (Draft, error) {
	sections, _ := json.Marshal(d.Sections)
	data, _ := json.Marshal(d.ThemeData)
	out := Draft{Design: d, PreviewToken: newPreviewToken()}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `INSERT INTO store_theme_versions (tenant_id, kind, slug, sections, theme_data, style, trusted, preview_token, preview_until, saved_at)
			VALUES ($1, 'draft', $2, $3::jsonb, $4::jsonb, $5, $6, $7, NOW() + $8 * INTERVAL '1 second', NOW())
			ON CONFLICT (tenant_id, kind) DO UPDATE SET slug = EXCLUDED.slug, sections = EXCLUDED.sections, theme_data = EXCLUDED.theme_data,
				style = EXCLUDED.style, trusted = EXCLUDED.trusted, preview_token = EXCLUDED.preview_token,
				preview_until = EXCLUDED.preview_until, saved_at = NOW()
			RETURNING preview_until, saved_at`,
			tid, d.Slug, string(sections), string(data), d.Style, d.Trusted, out.PreviewToken, PreviewFor.Seconds()).Scan(&out.PreviewUntil, &out.SavedAt)
	})
	return out, err
}

func scanVersion(row pgx.Row) (Draft, error) {
	d := Draft{Design: Design{Sections: map[string]string{}, ThemeData: map[string]any{}}}
	var sections, data []byte
	var until *time.Time
	err := row.Scan(&d.Slug, &sections, &data, &d.Style, &d.Trusted, &d.PreviewToken, &until, &d.SavedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNoDraft
	}
	if err != nil {
		return d, err
	}
	if until != nil {
		d.PreviewUntil = *until
	}
	_ = json.Unmarshal(sections, &d.Sections)
	_ = json.Unmarshal(data, &d.ThemeData)
	return d, nil
}

const versionCols = `slug, sections, theme_data, style, trusted, preview_token, preview_until, saved_at`

// GetDraft returns the store's draft (ErrNoDraft when none).
func (s *Designs) GetDraft(ctx context.Context, tid uuid.UUID) (Draft, error) {
	var d Draft
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		d, err = scanVersion(tx.QueryRow(ctx, `SELECT `+versionCols+` FROM store_theme_versions WHERE tenant_id = $1 AND kind = 'draft'`, tid))
		return err
	})
	return d, err
}

// DraftByToken returns the draft a preview link opens: the token must match and not be expired.
func (s *Designs) DraftByToken(ctx context.Context, tid uuid.UUID, token string) (Design, error) {
	if token == "" {
		return Design{}, ErrNoDraft
	}
	d, err := s.GetDraft(ctx, tid)
	if err != nil && !errors.Is(err, ErrNoDraft) {
		return Design{}, err
	}
	if err == nil && d.PreviewToken != "" && subtle.ConstantTimeCompare([]byte(token), []byte(d.PreviewToken)) == 1 && time.Now().Before(d.PreviewUntil) {
		return d.Design, nil
	}
	// Not the draft: a design history entry's link (it opens that design the same way).
	var h Design
	err = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		h, err = historyByToken(ctx, tx, tid, token)
		return err
	})
	return h, err
}

// RenewPreview gives the draft a new preview link (the old one stops working).
func (s *Designs) RenewPreview(ctx context.Context, tid uuid.UUID) (Draft, error) {
	token := newPreviewToken()
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE store_theme_versions SET preview_token = $2, preview_until = NOW() + $3 * INTERVAL '1 second'
			WHERE tenant_id = $1 AND kind = 'draft'`, tid, token, PreviewFor.Seconds())
		if err == nil && tag.RowsAffected() == 0 {
			return ErrNoDraft
		}
		return err
	})
	if err != nil {
		return Draft{}, err
	}
	return s.GetDraft(ctx, tid)
}

// keepPrevious copies the live design to 'previous' inside tx. With no live design the store shows
// its built-in home, so an empty 'previous' is kept: rolling back to it brings the built-in home back.
func keepPrevious(ctx context.Context, tx pgx.Tx, tid uuid.UUID) error {
	if err := beforeChange(ctx, tx, tid); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `INSERT INTO store_theme_versions (tenant_id, kind, slug, sections, theme_data, style, trusted, saved_at)
		SELECT t.id, 'previous', COALESCE(s.slug, ''), COALESCE(s.sections, '{}'), COALESCE(s.theme_data, '{}'), COALESCE(s.style, ''),
			COALESCE(s.trusted, false), COALESCE(s.updated_at, NOW())
		FROM tenants t LEFT JOIN store_themes s ON s.tenant_id = t.id WHERE t.id = $1
		ON CONFLICT (tenant_id, kind) DO UPDATE SET slug = EXCLUDED.slug, sections = EXCLUDED.sections, theme_data = EXCLUDED.theme_data,
			style = EXCLUDED.style, trusted = EXCLUDED.trusted, saved_at = EXCLUDED.saved_at`, tid)
	return err
}

// moveToLive replaces the live design with the version of the given kind, inside tx.
func moveToLive(ctx context.Context, tx pgx.Tx, tid uuid.UUID, kind string) error {
	tag, err := tx.Exec(ctx, `INSERT INTO store_themes (tenant_id, slug, sections, theme_data, style, trusted, updated_at)
		SELECT tenant_id, slug, sections, theme_data, style, trusted, NOW() FROM store_theme_versions WHERE tenant_id = $1 AND kind = $2
		ON CONFLICT (tenant_id) DO UPDATE SET slug = EXCLUDED.slug, sections = EXCLUDED.sections, theme_data = EXCLUDED.theme_data,
			style = EXCLUDED.style, trusted = EXCLUDED.trusted, updated_at = NOW()`, tid, kind)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNoDraft
	}
	return err
}

// Publish makes the draft the live design and keeps the replaced one as 'previous'.
func (s *Designs) Publish(ctx context.Context, tid uuid.UUID) error {
	return s.designTx(ctx, tid, func(tx pgx.Tx) error {
		// Lock the draft first, so two publishes do not both run.
		var one int
		err := tx.QueryRow(ctx, `SELECT 1 FROM store_theme_versions WHERE tenant_id = $1 AND kind = 'draft' FOR UPDATE`, tid).Scan(&one)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNoDraft
		}
		if err != nil {
			return err
		}
		// All or nothing (owner, 2026-12-09): a draft with any problem is never published.
		dr, err := scanVersion(tx.QueryRow(ctx, `SELECT `+versionCols+` FROM store_theme_versions WHERE tenant_id = $1 AND kind = 'draft'`, tid))
		if err != nil {
			return err
		}
		if f, err := s.Check(ctx, tid, dr.Design); err != nil {
			return err
		} else if len(f) > 0 {
			return &Problems{Fields: f}
		}
		if err := keepPrevious(ctx, tx, tid); err != nil {
			return err
		}
		if err := moveToLive(ctx, tx, tid, "draft"); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `DELETE FROM store_theme_versions WHERE tenant_id = $1 AND kind = 'draft'`, tid); err != nil {
			return err
		}
		return snapshotLive(ctx, tx, tid, LabelPublish)
	})
}

// Discard deletes the draft.
func (s *Designs) Discard(ctx context.Context, tid uuid.UUID) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `DELETE FROM store_theme_versions WHERE tenant_id = $1 AND kind = 'draft'`, tid)
		return err
	})
}

// Rollback swaps the live design and the previous one (a second rollback undoes the first).
func (s *Designs) Rollback(ctx context.Context, tid uuid.UUID) error {
	return s.designTx(ctx, tid, func(tx pgx.Tx) error {
		var sections, data []byte
		var slug, style string
		var trusted bool
		var at time.Time
		err := tx.QueryRow(ctx, `SELECT slug, sections, theme_data, style, trusted, saved_at FROM store_theme_versions
			WHERE tenant_id = $1 AND kind = 'previous' FOR UPDATE`, tid).Scan(&slug, &sections, &data, &style, &trusted, &at)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNoDraft
		}
		if err != nil {
			return err
		}
		if err := s.checkStored(ctx, tid, sections, data, style); err != nil {
			return err
		}
		if err := keepPrevious(ctx, tx, tid); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `INSERT INTO store_themes (tenant_id, slug, sections, theme_data, style, trusted, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, NOW())
			ON CONFLICT (tenant_id) DO UPDATE SET slug = EXCLUDED.slug, sections = EXCLUDED.sections, theme_data = EXCLUDED.theme_data,
				style = EXCLUDED.style, trusted = EXCLUDED.trusted, updated_at = NOW()`, tid, slug, sections, data, style, trusted)
		if err != nil {
			return err
		}
		return snapshotLive(ctx, tx, tid, LabelRollback)
	})
}

// ResetToBuiltIn removes the live design so the store shows its built-in home; the removed design is
// kept as 'previous' (rollback brings it back).
func (s *Designs) ResetToBuiltIn(ctx context.Context, tid uuid.UUID) error {
	return s.designTx(ctx, tid, func(tx pgx.Tx) error {
		if err := keepPrevious(ctx, tx, tid); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM store_themes WHERE tenant_id = $1`, tid); err != nil {
			return err
		}
		return snapshotLive(ctx, tx, tid, LabelReset)
	})
}

// HasLive says whether the store shows a design (false: its built-in home).
func (s *Designs) HasLive(ctx context.Context, tid uuid.UUID) (bool, error) {
	var ok bool
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM store_themes WHERE tenant_id = $1 AND (sections <> '{}' OR style <> ''))`, tid).Scan(&ok)
	})
	return ok, err
}

// HasPrevious says whether a rollback is possible.
func (s *Designs) HasPrevious(ctx context.Context, tid uuid.UUID) (bool, error) {
	var ok bool
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM store_theme_versions WHERE tenant_id = $1 AND kind = 'previous')`, tid).Scan(&ok)
	})
	return ok, err
}

// StoreLink is the address of the live store: its own domain when active, else <slug>.<storeHost>
// ("" when the store is not found).
func (s *Designs) StoreLink(ctx context.Context, tid uuid.UUID, storeHost string) string {
	var slug, domain string
	if err := s.pool.QueryRow(ctx, `SELECT t.slug, COALESCE((SELECT d.domain FROM store_domains d WHERE d.tenant_id = t.id AND d.status = 'active' ORDER BY d.domain LIMIT 1), '')
		FROM tenants t WHERE t.id = $1`, tid).Scan(&slug, &domain); err != nil {
		return ""
	}
	if domain != "" {
		return "https://" + domain + "/"
	}
	return "https://" + slug + "." + storeHost + "/"
}

// PreviewLink is the address that opens the draft on the store with its real data.
func (s *Designs) PreviewLink(ctx context.Context, tid uuid.UUID, storeHost, token string) string {
	link := s.StoreLink(ctx, tid, storeHost)
	if link == "" || token == "" {
		return ""
	}
	return link + "?preview=" + token
}
