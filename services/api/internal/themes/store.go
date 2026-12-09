package themes

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/db"
)

// Design is a store's theme: the home section templates, the merchant's settings and the CSS.
type Design struct {
	Slug      string            `json:"slug"`
	Sections  map[string]string `json:"sections"`
	ThemeData map[string]any    `json:"themeData"`
	Style     string            `json:"style"`
	Trusted   bool              `json:"trusted"`
	// Broken: the live full theme failed to render; the store shows its built-in design.
	Broken bool `json:"-"`
}

// MaxStyle is the largest CSS accepted.
const MaxStyle = 400 << 10

// Validate checks every template and the CSS; keys are the section ids of the contract.
func (d Design) Validate(trust Trust) map[string]string {
	f := map[string]string{}
	for key, src := range d.Sections {
		if !knownSection(key) {
			f["sections."+key] = "قالب غير معروف. قوالب الثيم: " + strings.Join(FullPages, "، ") + "."
			continue
		}
		if err := Check(src, trust); err != nil {
			f["sections."+key] = strings.TrimPrefix(err.Error(), ErrInvalid.Error()+": ")
		}
	}
	if len(d.Style) > MaxStyle {
		f["style"] = "ملف التنسيق أكبر من 400 كيلوبايت."
	} else if trust == Untrusted {
		if msg := cssProblem(d.Style); msg != "" {
			f["style"] = msg
		}
	}
	if raw, _ := json.Marshal(d.ThemeData); len(raw) > 200<<10 {
		f["themeData"] = "إعدادات الثيم كبيرة جدًا."
	}
	return f
}

// Designs reads and saves designs.
type Designs struct {
	pool    *pgxpool.Pool
	checker Checker
	// pageChecker test-renders a landing or own page draft before it is published.
	pageChecker func(ctx context.Context, tid uuid.UUID, l Landing) error
}

func NewDesigns(pool *pgxpool.Pool) *Designs { return &Designs{pool: pool} }

// Get returns the store's design (empty when none was saved: the store shows its built-in home).
func (s *Designs) Get(ctx context.Context, tid uuid.UUID) (Design, error) {
	d := Design{Sections: map[string]string{}, ThemeData: map[string]any{}}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var sections, data []byte
		err := tx.QueryRow(ctx, `SELECT slug, sections, theme_data, style, trusted, COALESCE(broken_at >= updated_at, false) FROM store_themes WHERE tenant_id = $1`, tid).
			Scan(&d.Slug, &sections, &data, &d.Style, &d.Trusted, &d.Broken)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		_ = json.Unmarshal(sections, &d.Sections)
		_ = json.Unmarshal(data, &d.ThemeData)
		return nil
	})
	return d, err
}

// Save replaces the store's design (the caller validated it).
func (s *Designs) Save(ctx context.Context, tid uuid.UUID, d Design) error {
	sections, _ := json.Marshal(d.Sections)
	data, _ := json.Marshal(d.ThemeData)
	return s.designTx(ctx, tid, func(tx pgx.Tx) error {
		// The replaced design stays as 'previous' for one-click rollback.
		if err := keepPrevious(ctx, tx, tid); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO store_themes (tenant_id, slug, sections, theme_data, style, trusted, updated_at)
			VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6, NOW())
			ON CONFLICT (tenant_id) DO UPDATE SET slug = EXCLUDED.slug, sections = EXCLUDED.sections, theme_data = EXCLUDED.theme_data,
				style = EXCLUDED.style, trusted = EXCLUDED.trusted, updated_at = NOW()`,
			tid, d.Slug, string(sections), string(data), d.Style, d.Trusted)
		if err != nil {
			return err
		}
		return snapshotLive(ctx, tx, tid, LabelSave)
	})
}

// designTx runs fn in the store's tx after taking the store's design lock first, so two changes of
// the live design (save, publish, rollback, restore, reset) never interleave and lose 'previous'.
func (s *Designs) designTx(ctx context.Context, tid uuid.UUID, fn func(pgx.Tx) error) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('theme:' || $1::text))`, tid); err != nil {
			return err
		}
		return fn(tx)
	})
}
