package storefront

import (
	"context"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/storekeys"
	"coco/services/api/internal/themes"
)

// LandingPage is a landing page rendered on the server with the store's live data (owner 2026-12-08).
// Preview is "draft" when a valid preview link shows the draft, "expired" when the link is wrong or old.
type LandingPage struct {
	Slug        string `json:"slug"`
	Title       string `json:"title"`
	Description string `json:"description"`
	ProductID   string `json:"productId"`
	HTML        string `json:"html"`
	Style       string `json:"style"`
	Preview     string `json:"preview,omitempty"`
	// Themed: the page sits inside the store's full theme layout (header and footer included).
	Themed bool `json:"themed"`
	// Problem: why a draft could not render (preview links only).
	Problem string `json:"problem,omitempty"`
}

// ErrNoPage: no published page at this address (and no valid preview link).
var ErrNoPage = errors.New("no page")

// Landing renders the page at slug.
func (s *Service) Landing(ctx context.Context, tid uuid.UUID, slug, preview string) (LandingPage, error) {
	if s.designs == nil {
		return LandingPage{}, ErrNoPage
	}
	l, mode, err := s.designs.PageToShow(ctx, tid, slug, preview)
	if errors.Is(err, themes.ErrPageNotFound) {
		return LandingPage{Preview: mode}, ErrNoPage
	}
	if err != nil {
		return LandingPage{}, err
	}
	d, err := s.designs.Get(ctx, tid)
	if err != nil {
		return LandingPage{}, err
	}
	b, err := s.themeBindings(ctx, tid, d.ThemeData, l.ProductID)
	if err != nil {
		return LandingPage{}, err
	}
	b["page"] = pageBinding(l)
	out := LandingPage{Slug: l.Slug, Title: l.Title, Description: l.Description, ProductID: l.ProductID, Style: l.Style, Preview: mode}
	out.HTML, out.Themed, err = renderOwnPage(d, l.Body, b)
	if err != nil {
		if mode == "draft" {
			out.Problem = err.Error()
			return out, nil
		}
		// A live page that fails is not shown (owner, 2026-12-09); the store app falls back.
		return LandingPage{Preview: mode}, ErrNoPage
	}
	if out.Themed {
		out.Style = d.Style + "\n" + l.Style
	}
	return out, nil
}

// pageBinding is the page's own values for its template, escaped like every store text
// (themes.Esc): a title is text, never markup.
func pageBinding(l themes.Landing) map[string]any {
	return map[string]any{"slug": themes.Esc(l.Slug), "title": themes.Esc(l.Title), "description": themes.Esc(l.Description)}
}

// renderOwnPage renders a landing or own page: inside the full theme's layout when the store has a
// working one, else alone. Pages are always written by the merchant or an AI tool, so always cleaned.
func renderOwnPage(d themes.Design, body string, b map[string]any) (string, bool, error) {
	if d.IsFull() && !d.Broken {
		d.Trusted = false
		html, err := themes.InLayout(d, body, b)
		return html, true, err
	}
	html, err := themes.Render(body, b, nil)
	return themes.Clean(html), false, err
}

// CheckPage test-renders a page draft with the store's real data (the pages' publish check).
func (s *Service) CheckPage(ctx context.Context, tid uuid.UUID, l themes.Landing) error {
	_, err := s.RenderOwnPage(ctx, tid, l, l.DraftBody)
	return err
}

// RenderOwnPage renders body as page l with the store's real data, inside the live full theme's
// layout when there is one (the AI tools' render_page; the cleaned HTML customers would get).
func (s *Service) RenderOwnPage(ctx context.Context, tid uuid.UUID, l themes.Landing, body string) (string, error) {
	d, err := s.designs.Get(ctx, tid)
	if err != nil {
		return "", err
	}
	b, err := s.themeBindings(ctx, tid, d.ThemeData, l.ProductID)
	if err != nil {
		return "", err
	}
	b["page"] = pageBinding(l)
	html, _, err := renderOwnPage(d, body, b)
	return html, err
}

func (h *Handler) landing(w http.ResponseWriter, r *http.Request) {
	preview := r.URL.Query().Get("preview")
	if preview != "" {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex")
	}
	page, err := h.svc.Landing(r.Context(), storekeys.TenantID(r), chi.URLParam(r, "slug"), preview)
	if errors.Is(err, ErrNoPage) {
		httpx.Error(w, http.StatusNotFound, "not_found", "الصفحة غير موجودة.", nil)
		return
	}
	if err != nil {
		writeError(w, err)
		return
	}
	if preview == "" {
		writePublic(w, r, 60, page)
		return
	}
	httpx.JSON(w, http.StatusOK, page)
}
