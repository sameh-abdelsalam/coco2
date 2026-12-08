package storefront

import (
	"context"
	"errors"
	"net/http"

	"github.com/google/uuid"

	"koko/services/api/internal/platform/httpx"
	"koko/services/api/internal/storekeys"
	"koko/services/api/internal/themes"
)

// PageSectionsResult is the add-on sections of a store page (product, category) rendered with the
// page's record; Preview as on /home.
type PageSectionsResult struct {
	Sections []HomeSection `json:"sections"`
	Preview  string        `json:"preview,omitempty"`
}

// designFor is the design a visit sees: the draft or a history entry for a valid preview token,
// otherwise the live design. mode is "draft", "expired" or "".
func (s *Service) designFor(ctx context.Context, tid uuid.UUID, preview string) (themes.Design, string, error) {
	if preview != "" {
		d, err := s.designs.DraftByToken(ctx, tid, preview)
		if err == nil {
			return d, "draft", nil
		}
		if !errors.Is(err, themes.ErrNoDraft) {
			return d, "", err
		}
		d, err = s.designs.Get(ctx, tid)
		return d, "expired", err
	}
	d, err := s.designs.Get(ctx, tid)
	return d, "", err
}

// PageSections renders the add-on sections of page ("product" or "category") for the record ref.
func (s *Service) PageSections(ctx context.Context, tid uuid.UUID, page, ref, preview string) (PageSectionsResult, error) {
	out := PageSectionsResult{Sections: []HomeSection{}}
	ids, ok := themes.PageSections[page]
	if !ok || s.designs == nil {
		return out, nil
	}
	d, mode, err := s.designFor(ctx, tid, preview)
	out.Preview = mode
	if err != nil {
		return out, err
	}
	has := false
	for _, id := range ids {
		has = has || d.Sections[id] != ""
	}
	if !has {
		return out, nil
	}
	productID := ""
	if page == "product" {
		productID = ref
	}
	b, err := s.themeBindings(ctx, tid, d.ThemeData, productID)
	if err != nil {
		return out, err
	}
	if page == "category" {
		list, _ := b["categories"].([]any)
		for _, it := range list {
			if c, ok := it.(map[string]any); ok && (c["id"] == themes.Esc(ref) || c["slug"] == themes.Esc(ref)) {
				b["category"] = c
			}
		}
	}
	for _, id := range ids {
		if d.Sections[id] == "" {
			continue
		}
		html, err := themes.Render(d.Sections[id], b, nil)
		if err != nil {
			continue // a broken section never takes the page down
		}
		if !d.Trusted {
			html = themes.Clean(html)
		}
		out.Sections = append(out.Sections, HomeSection{ID: id, HTML: html})
	}
	return out, nil
}

func (h *Handler) pageSections(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	res, err := h.svc.PageSections(r.Context(), storekeys.TenantID(r), q.Get("page"), q.Get("ref"), q.Get("preview"))
	if err != nil {
		writeError(w, err)
		return
	}
	if q.Get("preview") != "" {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex")
	} else {
		w.Header().Set("Cache-Control", "public, max-age=60")
	}
	httpx.JSON(w, http.StatusOK, res)
}
