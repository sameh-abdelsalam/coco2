package storefront

import (
	"context"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"koko/services/api/internal/platform/httpx"
	"koko/services/api/internal/storekeys"
	"koko/services/api/internal/themes"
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
	b["page"] = map[string]any{"slug": l.Slug, "title": l.Title, "description": l.Description}
	html, err := themes.Render(l.Body, b, nil)
	if err != nil {
		html = "" // a broken page shows empty, never an error trace
	}
	// Pages are always written by the merchant or an AI tool.
	return LandingPage{Slug: l.Slug, Title: l.Title, Description: l.Description, ProductID: l.ProductID, HTML: themes.Clean(html), Style: l.Style, Preview: mode}, nil
}

func (h *Handler) landing(w http.ResponseWriter, r *http.Request) {
	preview := r.URL.Query().Get("preview")
	if preview != "" {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex")
	} else {
		w.Header().Set("Cache-Control", "public, max-age=60")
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
	httpx.JSON(w, http.StatusOK, page)
}
