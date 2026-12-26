package storefront

import (
	"context"
	"errors"
	"fmt"
	"html"
	"net/http"
	"strconv"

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
// "category" (id or slug), results for "search" (q). The pages that list products carry their own
// page of them (list) with `pagination`. ok is false when ref names no record.
func (s *Service) pageBindings(ctx context.Context, tid uuid.UUID, d themes.Design, a themes.Ask) (map[string]any, bool, error) {
	page, ref := a.Page, a.Ref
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
		if !ok {
			return b, false, nil
		}
		// From the whole category, not only from the store's newest products.
		category, _ := p["category"].(string)
		b["related"] = []any{}
		if category != "" {
			list, _, err := s.themeList(ctx, tid, b, ProductQuery{categoryName: html.UnescapeString(category), Limit: 9})
			if err != nil {
				return nil, false, err
			}
			b["related"] = without(list, p["id"], 8)
		}
		return b, true, nil
	case "category":
		list, _ := b["categories"].([]any)
		for _, it := range list {
			if c, ok := it.(map[string]any); ok && (c["id"] == themes.Esc(ref) || c["slug"] == themes.Esc(ref)) {
				b["category"] = c
				path, _ := c["url"].(string)
				name, _ := c["name"].(string)
				err := s.listPage(ctx, tid, b, "products", path, ProductQuery{categoryName: html.UnescapeString(name)}, a)
				return b, true, err
			}
		}
		return b, false, nil
	case "products":
		return b, true, s.listPage(ctx, tid, b, "products", storeURL(b)+"/products", ProductQuery{}, a)
	case "search":
		b["search_query"] = themes.Esc(a.Q)
		return b, true, s.listPage(ctx, tid, b, "results", storeURL(b)+"/search", ProductQuery{Search: a.Q}, a)
	}
	return b, true, nil
}

// themePageSize is how many products a theme's list page shows at once, as the built-in design does.
const themePageSize = 24

func storeURL(b map[string]any) string {
	st, _ := b["store"].(map[string]any)
	u, _ := st["url"].(string)
	return u
}

// themeList is one page of products as templates see them.
func (s *Service) themeList(ctx context.Context, tid uuid.UUID, b map[string]any, q ProductQuery) ([]any, ProductPage, error) {
	snap, err := s.snapshot(ctx, tid)
	if err != nil {
		return nil, ProductPage{}, err
	}
	products, categories := snap.products, snap.categories
	q.texts = snap.texts
	found := listProducts(products, categories, q)
	if last := (found.Total + found.Limit - 1) / found.Limit; found.Page > last && last > 0 {
		q.Page = last // an old link to a page that is gone opens the last one, never an empty page
		found = listProducts(products, categories, q)
	}
	out := make([]any, 0, len(found.Data))
	for _, pr := range found.Data {
		out = append(out, themes.ProductBinding(toThemeProduct(pr), storeURL(b)))
	}
	return out, found, nil
}

// listPage puts the visit's page of products in b[key], and `pagination` with its links.
func (s *Service) listPage(ctx context.Context, tid uuid.UUID, b map[string]any, key, path string, q ProductQuery, a themes.Ask) error {
	q.Limit, q.Page, q.Sort = themePageSize, a.PageNo, a.Sort
	list, found, err := s.themeList(ctx, tid, b, q)
	if err != nil {
		return err
	}
	b[key] = list
	b["pagination"] = themes.Pagination(path, q.Search, a.Sort, found.Page, found.Limit, found.Total)
	return nil
}

// Page renders page (one of themes.StorePages) of the store's full theme.
func (s *Service) Page(ctx context.Context, tid uuid.UUID, a themes.Ask, preview string) (PageResult, error) {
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
		known = known || p == a.Page
	}
	if !known {
		a.Page = "not_found"
	}
	b, ok, err := s.pageBindings(ctx, tid, d, a)
	if err != nil {
		return out, err
	}
	if !ok {
		a.Page = "not_found"
	}
	body, err := themes.RenderPage(d, a.Page, b)
	if err != nil {
		if mode == "draft" {
			out.Problem = err.Error()
			return out, nil
		}
		// The live theme failed: the whole store goes back to the built-in design, never a mix.
		return out, s.designs.MarkBroken(ctx, tid)
	}
	out.Themed, out.HTML, out.Style = true, body, d.Style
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
		b, _, err := s.pageBindings(ctx, tid, d, themes.Ask{Page: page, Ref: refs[page]})
		if err != nil {
			return nil, err
		}
		if _, err := themes.RenderPage(d, page, b); err != nil {
			f["sections."+page] = "فشل عرض الصفحة ببيانات المتجر: " + err.Error()
		}
	}
	return f, nil
}

// without is up to n products of list other than the one with this id.
func without(list []any, id any, n int) []any {
	out := []any{}
	for _, it := range list {
		if m, ok := it.(map[string]any); ok && m["id"] != id && len(out) < n {
			out = append(out, m)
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
func (s *Service) RenderDesign(ctx context.Context, tid uuid.UUID, d themes.Design, a themes.Ask) (string, error) {
	page := a.Page
	if a.Ref == "" && (page == "product" || page == "category") {
		base, err := s.themeBindings(ctx, tid, d.ThemeData, "")
		if err != nil {
			return "", err
		}
		list := map[string]string{"product": "products", "category": "categories"}[page]
		a.Ref = firstID(base, list)
	}
	b, ok, err := s.pageBindings(ctx, tid, d, a)
	if err != nil {
		return "", err
	}
	if !ok {
		return "", fmt.Errorf("لا يوجد %s بالمعرّف %q في المتجر", page, a.Ref)
	}
	return themes.RenderPage(d, page, b)
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	no, _ := strconv.Atoi(q.Get("page"))
	ask := themes.Ask{Page: q.Get("name"), Ref: q.Get("ref"), Q: q.Get("q"), PageNo: no, Sort: q.Get("sort")}
	res, err := h.svc.Page(r.Context(), storekeys.TenantID(r), ask, q.Get("preview"))
	if err != nil {
		writeError(w, err)
		return
	}
	if q.Get("preview") == "" {
		writePublic(w, r, 60, res)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Robots-Tag", "noindex")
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
