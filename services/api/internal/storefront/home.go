package storefront

import (
	"context"
	"fmt"
	"strings"

	"github.com/google/uuid"

	"coco/services/api/internal/discounts"
	"coco/services/api/internal/themes"
)

// WithThemes gives the service the store designs and the store host (for the full theme pages).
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
	link := "https://" + cfg.Store.Slug + "." + s.storeHost
	if s.designs != nil {
		// The merchant's own domain when one is active, so theme links stay on it.
		if own := strings.TrimSuffix(s.designs.StoreLink(ctx, tid, s.storeHost), "/"); own != "" {
			link = own
		}
	}
	p := themes.Page{Store: themes.Store{Name: cfg.Store.Name, Slug: cfg.Store.Slug, URL: link, Logo: cfg.Store.Logo, Bio: cfg.Store.Bio,
		Announcement: cfg.Store.Announcement, Phone: cfg.Store.Phone, WhatsApp: cfg.Store.WhatsApp, Email: cfg.Store.Email, Address: cfg.Store.Address,
		ShippingPolicy: cfg.Store.ShippingPolicy, ReturnPolicy: cfg.Store.ReturnPolicy, Social: cfg.Store.Social}, ThemeData: themeData}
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
	b["offers"] = s.offersBinding(ctx, tid)
	if productID != "" {
		// A landing page about one product: product is that product, wherever it sits in the catalog.
		if pr, ok := findProduct(products, categories, productID); ok {
			b["product"] = themes.ProductBinding(toThemeProduct(publicProduct(pr)), link)
		}
	}
	return b, nil
}

// offersBinding lists the discount codes the merchant shows in the store and that work today
// (offers in the theme contract). A failed read shows no offers rather than failing the page.
func (s *Service) offersBinding(ctx context.Context, tid uuid.UUID) []any {
	out := []any{}
	if s.discounts == nil {
		return out
	}
	list, err := s.discounts.List(ctx, tid)
	if err != nil {
		return out
	}
	today := s.today()
	for _, d := range list {
		if !d.ShowInStore || discounts.StateOf(d, today) != "active" {
			continue
		}
		label := "خصم " + d.Value.Format()
		if d.Type == "percent" {
			label = fmt.Sprintf("خصم %g%%", d.Value.EGP())
		}
		minimum := 0.0
		if d.MinSubtotal != nil {
			minimum = d.MinSubtotal.EGP()
		}
		out = append(out, map[string]any{"code": themes.Esc(d.Code), "type": d.Type, "value": d.Value.EGP(), "label": label,
			"min_subtotal": minimum, "ends_at": d.EndsAt})
	}
	return out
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
