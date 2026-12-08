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

// HomeSection is one rendered home section.
type HomeSection struct {
	ID   string `json:"id"`
	HTML string `json:"html"`
}

// Home is the store's home page from its theme: the sections rendered on the server with the
// store's live data, the theme's CSS and settings. Themed is false when the store has no theme
// (the store then shows its built-in home).
type Home struct {
	Themed bool `json:"themed"`
	// Replace: the sections replace the built-in home; false shows top_template and bottom_template
	// above and below the built-in home (owner 2026-12-08).
	Replace bool `json:"replace"`
	// Preview: "draft" when a valid preview link shows the unpublished draft, "expired" when the
	// link is wrong or old (the live design shows), "" otherwise.
	Preview   string         `json:"preview,omitempty"`
	Slug      string         `json:"slug,omitempty"`
	Sections  []HomeSection  `json:"sections"`
	Style     string         `json:"style,omitempty"`
	ThemeData map[string]any `json:"themeData,omitempty"`
}

// WithThemes gives the service the store designs and the store host (for GET /storefront/home).
func (s *Service) WithThemes(d *themes.Designs, storeHost string) *Service {
	s.designs, s.storeHost = d, storeHost
	return s
}

func asMaps(v any) []map[string]any {
	list, _ := v.([]any)
	out := []map[string]any{}
	for _, it := range list {
		if m, ok := it.(map[string]any); ok {
			out = append(out, m)
		}
	}
	return out
}

func str(m map[string]any, k string) string {
	s, _ := m[k].(string)
	return s
}

// Home renders the store's home page with its live design.
func (s *Service) Home(ctx context.Context, tid uuid.UUID) (Home, error) {
	return s.HomePreview(ctx, tid, "")
}

// HomePreview renders the draft when preview is its valid preview token, otherwise the live design.
func (s *Service) HomePreview(ctx context.Context, tid uuid.UUID, preview string) (Home, error) {
	out := Home{Sections: []HomeSection{}}
	if s.designs == nil {
		return out, nil
	}
	var d themes.Design
	var err error
	if preview != "" {
		d, err = s.designs.DraftByToken(ctx, tid, preview)
		out.Preview = "draft"
		if errors.Is(err, themes.ErrNoDraft) {
			out.Preview = "expired"
		}
	}
	if out.Preview != "draft" {
		d, err = s.designs.Get(ctx, tid)
	}
	if err != nil || len(d.Sections) == 0 {
		return out, err
	}
	b, err := s.themeBindings(ctx, tid, d.ThemeData, "")
	if err != nil {
		return out, err
	}
	settings, _ := d.ThemeData["sections"].(map[string]any)
	for _, id := range themes.SectionOrder {
		src := d.Sections[id]
		if src == "" {
			continue
		}
		sec, _ := settings[id].(map[string]any)
		html, err := themes.Render(src, b, sec)
		if err != nil {
			// A broken section never takes the page down: it is skipped.
			continue
		}
		if !d.Trusted {
			html = themes.Clean(html) // written by the merchant or an AI tool (audit A63)
		}
		out.Sections = append(out.Sections, HomeSection{ID: id, HTML: html})
	}
	out.Themed, out.Slug, out.Style, out.ThemeData = true, d.Slug, d.Style, d.ThemeData
	out.Replace = themes.ReplacesHome(d.Sections)
	return out, nil
}

func (h *Handler) home(w http.ResponseWriter, r *http.Request) {
	preview := r.URL.Query().Get("preview")
	home, err := h.svc.HomePreview(r.Context(), storekeys.TenantID(r), preview)
	if err != nil {
		writeError(w, err)
		return
	}
	if preview != "" {
		// A draft is never cached or indexed.
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex")
	}
	httpx.JSON(w, http.StatusOK, home)
}

// ThemeStyle is the design's CSS for every store page (the home sections come from /home).
type ThemeStyle struct {
	Style   string `json:"style"`
	Preview string `json:"preview,omitempty"` // as in Home
}

// StylePreview returns the draft's CSS for a valid preview token, otherwise the live CSS.
func (s *Service) StylePreview(ctx context.Context, tid uuid.UUID, preview string) (ThemeStyle, error) {
	out := ThemeStyle{}
	if s.designs == nil {
		return out, nil
	}
	if preview != "" {
		d, err := s.designs.DraftByToken(ctx, tid, preview)
		if err == nil {
			return ThemeStyle{Style: d.Style, Preview: "draft"}, nil
		}
		if !errors.Is(err, themes.ErrNoDraft) {
			return out, err
		}
		out.Preview = "expired"
	}
	d, err := s.designs.Get(ctx, tid)
	out.Style = d.Style
	return out, err
}

func (h *Handler) themeStyle(w http.ResponseWriter, r *http.Request) {
	preview := r.URL.Query().Get("preview")
	st, err := h.svc.StylePreview(r.Context(), storekeys.TenantID(r), preview)
	if err != nil {
		writeError(w, err)
		return
	}
	if preview != "" {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex")
	} else {
		w.Header().Set("Cache-Control", "public, max-age=60") // read on every visit; a publish shows within a minute
	}
	httpx.JSON(w, http.StatusOK, st)
}

// themeBindings is the data every template gets: the store, products, categories, slides and the
// merchant's settings; with productID, also product (a landing page about that product).
func (s *Service) themeBindings(ctx context.Context, tid uuid.UUID, themeData map[string]any, productID string) (map[string]any, error) {
	cfg, err := s.PublicConfig(ctx, tid)
	if err != nil {
		return nil, err
	}
	// One snapshot feeds the grid, the categories and their product counts, so a count is of
	// the whole catalog, not of the first 48 products.
	products, categories, err := s.catalogData(ctx, tid)
	if err != nil {
		return nil, err
	}
	page := listProducts(products, categories, ProductQuery{Limit: 48, Page: 1})
	cats := publicCategories(categories)
	link := "https://" + s.storeHost + "/store/" + cfg.Store.Slug
	p := themes.Page{Store: themes.Store{Name: cfg.Store.Name, Slug: cfg.Store.Slug, URL: link, Logo: cfg.Store.Logo, Bio: cfg.Store.Bio,
		Announcement: cfg.Store.Announcement, Phone: cfg.Store.Phone, WhatsApp: cfg.Store.WhatsApp}, ThemeData: themeData}
	for _, pr := range page.Data {
		p.Products = append(p.Products, toThemeProduct(pr))
	}
	counts := categoryCounts(products, categories)
	for _, c := range cats {
		p.Categories = append(p.Categories, themes.Category{ID: c.ID, Slug: c.Slug, Name: c.Name, Description: c.Description, Image: c.Image, Products: counts[c.Name]})
	}
	for _, sl := range asMaps(themeData["slides"]) {
		p.Slides = append(p.Slides, themes.Slide{Image: str(sl, "image"), MobileImage: str(sl, "mobile_image"), Alt: str(sl, "alt"), URL: str(sl, "url")})
	}
	b := themes.Bindings(p)
	b["shipping"], b["payments"] = shippingBinding(cfg.Shipping), paymentsBinding(cfg.Payments)
	if productID != "" {
		// A landing page about one product: product is that product, wherever it sits in the catalog.
		if pr, ok := findProduct(products, categories, productID); ok {
			b["product"] = themes.ProductBinding(toThemeProduct(publicProduct(pr)), link)
		}
	}
	return b, nil
}

func toThemeProduct(pr Product) themes.Product {
	tp := themes.Product{ID: pr.ID, Number: pr.Number, Name: pr.Name, Category: pr.Category, Description: pr.Description, Image: pr.Image,
		Images: pr.Images, HasVariants: pr.HasVariants}
	for _, v := range pr.Variants {
		tv := themes.Variant{ID: v.ID, Name: v.Name, Image: v.Image, Price: v.Price.EGP(), Availability: v.Availability}
		if v.CompareAtPrice != nil {
			tv.CompareAt = v.CompareAtPrice.EGP()
		}
		tp.Variants = append(tp.Variants, tv)
	}
	return tp
}

// shippingBinding is where the store ships and for how much (amounts in pounds, for the money filter).
func shippingBinding(s ShippingInfo) map[string]any {
	govs := make([]map[string]any, 0, len(s.Governorates))
	for _, g := range s.Governorates {
		govs = append(govs, map[string]any{"name": themes.Esc(g.Name), "price": g.Price.EGP()})
	}
	out := map[string]any{"governorates": govs, "free_from": nil, "cod_fee": nil}
	if s.FreeShippingFrom != nil {
		out["free_from"] = s.FreeShippingFrom.EGP()
	}
	if s.CodFee != nil {
		out["cod_fee"] = s.CodFee.EGP()
	}
	return out
}

// paymentsBinding is the store's payment methods by name.
func paymentsBinding(list []PaymentMethod) []map[string]any {
	out := make([]map[string]any, 0, len(list))
	for _, m := range list {
		out = append(out, map[string]any{"name": themes.Esc(m.Name), "pay_on_delivery": m.PayOnDelivery})
	}
	return out
}
