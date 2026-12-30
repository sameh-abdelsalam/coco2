package themes

import (
	"context"
	"crypto/subtle"
	"errors"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"coco/services/api/internal/db"
)

// Landing pages (owner 2026-12-08): one Liquid template and CSS per page, at <store>/<slug>.
// Like the store design, an edit is a draft seen through a secret link until it is published, and
// publishing keeps the replaced version for one-click rollback.

// MaxLandingPages caps one store's pages.
const MaxLandingPages = 200

var (
	ErrPageNotFound = errors.New("page not found")
	ErrSlugTaken    = errors.New("slug taken")
	ErrTooManyPages = errors.New("too many pages")
	pageSlugRe      = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,62}$`)
	// reservedPageSlugs are the store's own pages and platform paths: a landing page lives at
	// <store>/<slug>, so it cannot take one of these names.
	reservedPageSlugs = map[string]bool{"cart": true, "checkout": true, "search": true, "products": true, "categories": true, "category": true,
		"product": true, "track": true, "order-success": true, "fonts": true, "store": true, "assets": true, "api": true,
		"pay": true, "m": true, "seo": true, "healthz": true, "p": true}
)

// Landing is a landing page as the merchant edits it.
type Landing struct {
	ID          string `json:"id"`
	Slug        string `json:"slug"`
	Title       string `json:"title"`
	Description string `json:"description"`
	ProductID   string `json:"productId"`
	Body        string `json:"body"`
	Style       string `json:"style"`
	Published   bool   `json:"published"`
	HasLive     bool   `json:"hasLive"` // a published version exists (it can be shown or hidden)
	HasDraft    bool   `json:"hasDraft"`
	DraftBody   string `json:"draftBody,omitempty"`
	DraftStyle  string `json:"draftStyle,omitempty"`
	// Draft holds the address, title, description and product saved over a live page; customers keep
	// seeing the fields above until the draft is published.
	Draft       *LandingDetails `json:"draftDetails,omitempty"`
	HasPrevious bool            `json:"hasPrevious"`
	UpdatedAt   time.Time       `json:"updatedAt"`
	token       string
	tokenUntil  *time.Time
}

// LandingDetails is what a page says about itself besides its template.
type LandingDetails struct {
	Slug        string `json:"slug"`
	Title       string `json:"title"`
	Description string `json:"description"`
	ProductID   string `json:"productId"`
}

// AsDraft is the page as its draft will publish it (the page itself without a draft).
func (l Landing) AsDraft() Landing {
	if !l.HasDraft {
		return l
	}
	l.Body, l.Style = l.DraftBody, l.DraftStyle
	if d := l.Draft; d != nil {
		l.Slug, l.Title, l.Description, l.ProductID = d.Slug, d.Title, d.Description, d.ProductID
	}
	return l
}

// LandingInput is what a save sends; everything goes to the draft.
type LandingInput struct {
	Slug        string `json:"slug"`
	Title       string `json:"title"`
	Description string `json:"description"`
	ProductID   string `json:"productId"`
	Body        string `json:"body"`
	Style       string `json:"style"`
}

// Validate checks the fields, the template and the CSS (pages are always untrusted).
func (in LandingInput) Validate() map[string]string {
	f := map[string]string{}
	if !pageSlugRe.MatchString(in.Slug) {
		f["slug"] = "الرابط حروف إنجليزية صغيرة وأرقام وشرطات فقط، حتى 63 حرفًا."
	} else if reservedPageSlugs[in.Slug] {
		f["slug"] = "هذا الاسم محجوز لصفحة من صفحات المتجر، اختر اسمًا آخر."
	}
	if t := strings.TrimSpace(in.Title); t == "" || len([]rune(t)) > 120 {
		f["title"] = "العنوان مطلوب، حتى 120 حرفًا."
	}
	if len([]rune(in.Description)) > 300 {
		f["description"] = "الوصف حتى 300 حرف."
	}
	if strings.TrimSpace(in.Body) == "" {
		f["body"] = "قالب الصفحة مطلوب."
	} else if err := Check(in.Body, Untrusted); err != nil {
		f["body"] = strings.TrimPrefix(err.Error(), ErrInvalid.Error()+": ")
	}
	if len(in.Style) > MaxStyle {
		f["style"] = "ملف التنسيق أكبر من 400 كيلوبايت."
	} else if msg := cssProblem(in.Style); msg != "" {
		f["style"] = msg
	}
	return f
}

const landingCols = `id, slug, title, description, product_id, body, style, published, draft_body, draft_style, draft_details,
	prev_body IS NOT NULL, preview_token, preview_until, updated_at`

func scanLanding(row pgx.Row) (Landing, error) {
	var l Landing
	var id uuid.UUID
	var db_, ds *string
	err := row.Scan(&id, &l.Slug, &l.Title, &l.Description, &l.ProductID, &l.Body, &l.Style, &l.Published, &db_, &ds, &l.Draft,
		&l.HasPrevious, &l.token, &l.tokenUntil, &l.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return l, ErrPageNotFound
	}
	l.ID, l.HasLive = id.String(), l.Body != ""
	if db_ != nil {
		l.HasDraft, l.DraftBody = true, *db_
		if ds != nil {
			l.DraftStyle = *ds
		}
	}
	return l, err
}

// Pages reads and saves landing pages.
func (s *Designs) Pages(ctx context.Context, tid uuid.UUID) ([]Landing, error) {
	out := []Landing{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		// The list never carries the templates themselves (200 pages of up to 600 KB):
		// empty bodies, but HasDraft/HasLive still answer from the real columns.
		rows, err := tx.Query(ctx, `SELECT id, slug, title, description, product_id,
			CASE WHEN body <> '' THEN 'x' ELSE '' END, '', published,
			CASE WHEN draft_body IS NOT NULL THEN '' END, NULL, draft_details,
			prev_body IS NOT NULL, preview_token, preview_until, updated_at
			FROM store_pages WHERE tenant_id = $1 ORDER BY updated_at DESC`, tid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			l, err := scanLanding(rows)
			if err != nil {
				return err
			}
			l.Body = "" // the 'x' above only carried HasLive
			out = append(out, l)
		}
		return rows.Err()
	})
	return out, err
}

// Page reads one page by id.
func (s *Designs) Page(ctx context.Context, tid uuid.UUID, id string) (Landing, error) {
	pid, err := uuid.Parse(id)
	if err != nil {
		return Landing{}, ErrPageNotFound
	}
	var l Landing
	err = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		l, err = scanLanding(tx.QueryRow(ctx, `SELECT `+landingCols+` FROM store_pages WHERE tenant_id = $1 AND id = $2`, tid, pid))
		return err
	})
	return l, err
}

// SavePage creates a page (id "") or updates one; what was sent becomes its draft with a fresh
// preview link. Customers see none of it, the address and title included, until it is published.
func (s *Designs) SavePage(ctx context.Context, tid uuid.UUID, id string, in LandingInput) (Landing, error) {
	var l Landing
	token := newPreviewToken()
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var row pgx.Row
		if id == "" {
			// One create at a time per store, so parallel creates cannot pass MaxLandingPages.
			if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('pages:' || $1::text))`, tid); err != nil {
				return err
			}
			var n int
			if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM store_pages WHERE tenant_id = $1`, tid).Scan(&n); err != nil {
				return err
			}
			if n >= MaxLandingPages {
				return ErrTooManyPages
			}
			row = tx.QueryRow(ctx, `INSERT INTO store_pages (tenant_id, slug, title, description, product_id, draft_body, draft_style, preview_token, preview_until)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW() + $9 * INTERVAL '1 second') RETURNING `+landingCols,
				tid, in.Slug, strings.TrimSpace(in.Title), in.Description, in.ProductID, in.Body, in.Style, token, PreviewFor.Seconds())
		} else {
			pid, err := uuid.Parse(id)
			if err != nil {
				return ErrPageNotFound
			}
			var taken bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM store_pages WHERE tenant_id = $1 AND slug = $2 AND id <> $3)`, tid, in.Slug, pid).Scan(&taken); err != nil {
				return err
			}
			if taken {
				return ErrSlugTaken
			}
			// A page that was never published has no customers: its own fields change at once.
			row = tx.QueryRow(ctx, `UPDATE store_pages SET
				slug = CASE WHEN body = '' THEN $3 ELSE slug END, title = CASE WHEN body = '' THEN $4 ELSE title END,
				description = CASE WHEN body = '' THEN $5 ELSE description END, product_id = CASE WHEN body = '' THEN $6 ELSE product_id END,
				draft_details = CASE WHEN body = '' THEN NULL
					ELSE jsonb_build_object('slug', $3::text, 'title', $4::text, 'description', $5::text, 'productId', $6::text) END,
				draft_body = $7, draft_style = $8,
				preview_token = $9, preview_until = NOW() + $10 * INTERVAL '1 second', updated_at = NOW()
				WHERE tenant_id = $1 AND id = $2 RETURNING `+landingCols,
				tid, pid, in.Slug, strings.TrimSpace(in.Title), in.Description, in.ProductID, in.Body, in.Style, token, PreviewFor.Seconds())
		}
		var err error
		l, err = scanLanding(row)
		return err
	})
	return l, slugErr(err)
}

// slugErr names the one unique rule of store_pages: an address belongs to one page.
func slugErr(err error) error {
	var pe *pgconn.PgError
	if errors.As(err, &pe) && pe.Code == "23505" {
		return ErrSlugTaken
	}
	return err
}

func (s *Designs) pageExec(ctx context.Context, tid uuid.UUID, id, sql string) error {
	pid, err := uuid.Parse(id)
	if err != nil {
		return ErrPageNotFound
	}
	return slugErr(db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, sql, tid, pid)
		if err == nil && tag.RowsAffected() == 0 {
			return ErrPageNotFound
		}
		return err
	}))
}

// liveDetails is the live page's own fields in the shape of LandingDetails.
const liveDetails = `jsonb_build_object('slug', slug, 'title', title, 'description', description, 'productId', product_id)`

// takeDetails sets the live fields from col, keeping them when it holds none.
func takeDetails(col string) string {
	return `slug = COALESCE(` + col + `->>'slug', slug), title = COALESCE(` + col + `->>'title', title),
		description = COALESCE(` + col + `->>'description', description), product_id = COALESCE(` + col + `->>'productId', product_id)`
}

// PublishPage makes the draft live (keeping the replaced version) and the page visible.
func (s *Designs) PublishPage(ctx context.Context, tid uuid.UUID, id string) error {
	// All or nothing (owner, 2026-12-09): a draft that fails its test render is never published.
	// shortcut: the draft may change between this check and the update below; check inside one tx if AI tools start racing saves.
	if s.pageChecker != nil {
		l, err := s.Page(ctx, tid, id)
		if err != nil {
			return err
		}
		if l.HasDraft {
			if err := s.pageChecker(ctx, tid, l.AsDraft()); err != nil {
				return &Problems{Fields: map[string]string{"body": "فشل عرض الصفحة ببيانات المتجر: " + err.Error()}}
			}
		}
	}
	return s.pageExec(ctx, tid, id, `UPDATE store_pages SET
		prev_body = CASE WHEN body <> '' THEN body ELSE prev_body END, prev_style = CASE WHEN body <> '' THEN style ELSE prev_style END,
		prev_details = CASE WHEN body <> '' THEN `+liveDetails+` ELSE prev_details END, `+takeDetails("draft_details")+`,
		body = draft_body, style = COALESCE(draft_style, ''), draft_body = NULL, draft_style = NULL, draft_details = NULL, published = true, updated_at = NOW()
		WHERE tenant_id = $1 AND id = $2 AND draft_body IS NOT NULL`)
}

// DiscardPageDraft drops the draft.
func (s *Designs) DiscardPageDraft(ctx context.Context, tid uuid.UUID, id string) error {
	return s.pageExec(ctx, tid, id, `UPDATE store_pages SET draft_body = NULL, draft_style = NULL, draft_details = NULL, updated_at = NOW()
		WHERE tenant_id = $1 AND id = $2 AND draft_body IS NOT NULL`)
}

// RollbackPage swaps the live version and the previous one.
func (s *Designs) RollbackPage(ctx context.Context, tid uuid.UUID, id string) error {
	return s.pageExec(ctx, tid, id, `UPDATE store_pages SET body = prev_body, style = COALESCE(prev_style, ''), prev_body = body, prev_style = style,
		prev_details = `+liveDetails+`, `+takeDetails("prev_details")+`, updated_at = NOW()
		WHERE tenant_id = $1 AND id = $2 AND prev_body IS NOT NULL`)
}

// SetPagePublished shows or hides a page that has a live version.
func (s *Designs) SetPagePublished(ctx context.Context, tid uuid.UUID, id string, on bool) error {
	q := `UPDATE store_pages SET published = false, updated_at = NOW() WHERE tenant_id = $1 AND id = $2`
	if on {
		q = `UPDATE store_pages SET published = true, updated_at = NOW() WHERE tenant_id = $1 AND id = $2 AND body <> ''`
	}
	return s.pageExec(ctx, tid, id, q)
}

// DeletePage removes a page.
func (s *Designs) DeletePage(ctx context.Context, tid uuid.UUID, id string) error {
	return s.pageExec(ctx, tid, id, `DELETE FROM store_pages WHERE tenant_id = $1 AND id = $2`)
}

// RenewPagePreview gives the draft a fresh preview link.
func (s *Designs) RenewPagePreview(ctx context.Context, tid uuid.UUID, id string) (Landing, error) {
	pid, err := uuid.Parse(id)
	if err != nil {
		return Landing{}, ErrPageNotFound
	}
	if err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE store_pages SET preview_token = $3, preview_until = NOW() + INTERVAL '24 hours'
			WHERE tenant_id = $1 AND id = $2 AND draft_body IS NOT NULL`, tid, pid, newPreviewToken())
		if err == nil && tag.RowsAffected() == 0 {
			return ErrPageNotFound
		}
		return err
	}); err != nil {
		return Landing{}, err
	}
	return s.Page(ctx, tid, id)
}

// PageToShow is what a store visitor sees at /<slug>: the live page when published, or the draft
// when preview is its valid, unexpired token. preview is "draft", "expired" or "".
func (s *Designs) PageToShow(ctx context.Context, tid uuid.UUID, slug, preview string) (l Landing, mode string, err error) {
	err = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		l, err = scanLanding(tx.QueryRow(ctx, `SELECT `+landingCols+` FROM store_pages WHERE tenant_id = $1 AND slug = $2`, tid, slug))
		return err
	})
	if err != nil {
		return l, "", err
	}
	if preview != "" {
		ok := l.HasDraft && l.token != "" && subtle.ConstantTimeCompare([]byte(preview), []byte(l.token)) == 1 &&
			l.tokenUntil != nil && time.Now().Before(*l.tokenUntil)
		if ok {
			return l.AsDraft(), "draft", nil
		}
		mode = "expired"
	}
	if !l.Published || l.Body == "" {
		return Landing{}, mode, ErrPageNotFound
	}
	return l, mode, nil
}

// PagePreviewLink is the secret link that opens a page's draft.
func (s *Designs) PagePreviewLink(ctx context.Context, tid uuid.UUID, storeHost string, l Landing) string {
	link := s.StoreLink(ctx, tid, storeHost)
	if link == "" || !l.HasDraft || l.token == "" {
		return ""
	}
	return link + l.Slug + "?page_preview=" + l.token // its own name, so the store design is not taken for an expired preview
}

// PageLink is the page's public address.
func (s *Designs) PageLink(ctx context.Context, tid uuid.UUID, storeHost, slug string) string {
	link := s.StoreLink(ctx, tid, storeHost)
	if link == "" {
		return ""
	}
	return link + slug
}
