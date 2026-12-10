package storefront

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/google/uuid"

	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/storekeys"
	"coco/services/api/internal/themes"
)

// PageResult is one store page of a full theme, rendered on the server inside the theme's layout.
// Themed is false when the store shows its built-in design: no full theme, or the live one is broken
// (all or nothing, owner 2026-12-09).
type PageResult struct {
	Themed  bool   `json:"themed"`
	HTML    string `json:"html,omitempty"`
	Style   string `json:"style,omitempty"`
	Preview string `json:"preview,omitempty"` // as on /home
	// Problem: why a draft preview could not render (only on a preview link).
	Problem string `json:"problem,omitempty"`
}

// pageBindings is the data of one page: product for "product" (ref is its id), category for
// "category" (id or slug), results for "search" (q). ok is false when ref names no record.
func (s *Service) pageBindings(ctx context.Context, tid uuid.UUID, d themes.Design, page, ref, q string) (map[string]any, bool, error) {
	productID := ""
	if page == "product" {
		productID = ref
	}
	b, err := s.themeBindings(ctx, tid, d.ThemeData, productID)
	if err != nil {
		return nil, false, err
	}
	switch page {
	case "product":
		p, ok := b["product"].(map[string]any)
		if ok {
			b["related"] = related(b, p)
		}
		return b, ok, nil
	case "category":
		list, _ := b["categories"].([]any)
		for _, it := range list {
			if c, ok := it.(map[string]any); ok && (c["id"] == themes.Esc(ref) || c["slug"] == themes.Esc(ref)) {
				b["category"] = c
				return b, true, nil
			}
		}
		return b, false, nil
	case "search":
		products, categories, err := s.catalogData(ctx, tid)
		if err != nil {
			return nil, false, err
		}
		storeURL := ""
		if st, ok := b["store"].(map[string]any); ok {
			storeURL, _ = st["url"].(string)
		}
		found := listProducts(products, categories, ProductQuery{Search: q, Limit: 48, Page: 1})
		results := make([]any, 0, len(found.Data))
		for _, pr := range found.Data {
			results = append(results, themes.ProductBinding(toThemeProduct(pr), storeURL))
		}
		b["results"], b["search_query"] = results, themes.Esc(q)
	}
	return b, true, nil
}

// Page renders page (one of themes.StorePages) of the store's full theme.
func (s *Service) Page(ctx context.Context, tid uuid.UUID, page, ref, q, preview string) (PageResult, error) {
	out := PageResult{}
	if s.designs == nil {
		return out, nil
	}
	d, mode, err := s.designFor(ctx, tid, preview)
	out.Preview = mode
	if err != nil || !d.IsFull() || (mode != "draft" && d.Broken) {
		return out, err
	}
	known := false
	for _, p := range themes.StorePages {
		known = known || p == page
	}
	if !known {
		page = "not_found"
	}
	b, ok, err := s.pageBindings(ctx, tid, d, page, ref, q)
	if err != nil {
		return out, err
	}
	if !ok {
		page = "not_found"
	}
	html, err := themes.RenderPage(d, page, b)
	if err != nil {
		if mode == "draft" {
			out.Problem = err.Error()
			return out, nil
		}
		// The live theme failed: the whole store goes back to the built-in design, never a mix.
		return out, s.designs.MarkBroken(ctx, tid)
	}
	out.Themed, out.HTML, out.Style = true, html, d.Style
	return out, nil
}

// CheckDesign test-renders every page of a full theme with the store's real data (the first
// product and category), keyed like themes.Design.Validate. It is the designs' Checker.
func (s *Service) CheckDesign(ctx context.Context, tid uuid.UUID, d themes.Design) (map[string]string, error) {
	f := map[string]string{}
	if !d.IsFull() {
		return f, nil
	}
	base, err := s.themeBindings(ctx, tid, d.ThemeData, "")
	if err != nil {
		return nil, err
	}
	refs := map[string]string{"product": firstID(base, "products"), "category": firstID(base, "categories")}
	for _, page := range themes.StorePages {
		b, _, err := s.pageBindings(ctx, tid, d, page, refs[page], "")
		if err != nil {
			return nil, err
		}
		if _, err := themes.RenderPage(d, page, b); err != nil {
			f["sections."+page] = "فشل عرض الصفحة ببيانات المتجر: " + err.Error()
		}
	}
	return f, nil
}

// related are up to 8 other products of the product's category (the product page's suggestions).
func related(b map[string]any, p map[string]any) []any {
	out := []any{}
	list, _ := b["products"].([]any)
	for _, it := range list {
		if m, ok := it.(map[string]any); ok && m["id"] != p["id"] && m["category"] == p["category"] {
			out = append(out, m)
			if len(out) == 8 {
				break
			}
		}
	}
	return out
}

// firstID is the id of the first record of a list binding (products, categories), or "".
func firstID(b map[string]any, key string) string {
	if list, _ := b[key].([]any); len(list) > 0 {
		if m, ok := list[0].(map[string]any); ok {
			id, _ := m["id"].(string)
			return id
		}
	}
	return ""
}

// RenderDesign renders one store page of d with the store's real data, as customers would get it
// after the cleaner (the AI tools' render_page). Product and category pages without ref show the
// store's first one; a ref that names nothing is said, not shown as not_found.
func (s *Service) RenderDesign(ctx context.Context, tid uuid.UUID, d themes.Design, page, ref, q string) (string, error) {
	if ref == "" && (page == "product" || page == "category") {
		base, err := s.themeBindings(ctx, tid, d.ThemeData, "")
		if err != nil {
			return "", err
		}
		list := map[string]string{"product": "products", "category": "categories"}[page]
		ref = firstID(base, list)
	}
	b, ok, err := s.pageBindings(ctx, tid, d, page, ref, q)
	if err != nil {
		return "", err
	}
	if !ok {
		return "", fmt.Errorf("لا يوجد %s بالمعرّف %q في المتجر", page, ref)
	}
	return themes.RenderPage(d, page, b)
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	res, err := h.svc.Page(r.Context(), storekeys.TenantID(r), q.Get("name"), q.Get("ref"), q.Get("q"), q.Get("preview"))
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
