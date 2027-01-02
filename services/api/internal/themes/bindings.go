package themes

import (
	"html"
	"math"

	"coco/services/api/internal/platform/egypt"
)

// The store's data turned into the contract's identifiers (spec.go), every text escaped.

// Input data, filled by the storefront from its public catalog (never exact stock or costs).

type Variant struct {
	ID, Name, Image  string
	Price, CompareAt float64 // pounds; CompareAt 0 = no old price
	Availability     string  // in_stock | low_stock | sold_out
}

type Product struct {
	ID, Number, Name, Category, Description, Image string
	Images                                         []string
	HasVariants                                    bool
	Variants                                       []Variant
}

type Category struct {
	ID, Slug, Name, Description, Image string
	Products                           int
}

type Slide struct{ Image, MobileImage, Alt, URL string }

type Store struct {
	Name, Slug, URL, Logo, Bio, Phone, WhatsApp  string
	Email, Address, ShippingPolicy, ReturnPolicy string
	Social                                       map[string]string // facebook, instagram, tiktok... -> link
}

// Page is everything one home page render needs.
type Page struct {
	Store      Store
	Products   []Product
	Categories []Category
	Slides     []Slide
	// ThemeData are the merchant's theme settings (colors, texts); keys are free.
	ThemeData map[string]any
}

// esc makes every text from the store's data safe to place in HTML; templates never need escape.
func esc(s string) string { return html.EscapeString(s) }

// Esc escapes a store value for templates (every string a template gets is escaped).
func Esc(s string) string { return esc(s) }

func quantity(av string) int {
	switch av {
	case "sold_out":
		return 0
	case "low_stock":
		return 3
	}
	return 99
}

func productMap(p Product, storeURL string) map[string]any {
	price, compare := 0.0, 0.0
	available, priced := false, false
	av := "sold_out"
	for _, v := range p.Variants {
		available = available || v.Availability != "sold_out"
	}
	variants := []any{}
	props := []any{}
	for _, v := range p.Variants {
		// The cheapest price a customer can actually pay, as the built-in design shows it.
		if (!available || v.Availability != "sold_out") && (!priced || v.Price < price) {
			price, compare, priced = v.Price, v.CompareAt, true
		}
		if v.Availability != "sold_out" {
			if av == "sold_out" || v.Availability == "in_stock" {
				av = v.Availability
			}
		}
		q := quantity(v.Availability)
		img := v.Image
		if img == "" {
			img = p.Image
		}
		variants = append(variants, map[string]any{"id": esc(v.ID), "name": esc(v.Name), "price": v.Price, "compare_at_price": v.CompareAt,
			"image": esc(img), "available": v.Availability != "sold_out", "availability": v.Availability})
		out := v.Availability == "sold_out"
		props = append(props, map[string]any{"name": esc(v.Name), "value": esc(v.Name), "variant_id": esc(v.ID), "available": !out, "in_stock": !out,
			"out_of_stock": out, "is_out_of_stock": out, "disabled": out, "is_disabled": out, "quantity": q, "stock": q})
	}
	images := []any{}
	for _, im := range p.Images {
		images = append(images, esc(im))
	}
	if len(images) == 0 && p.Image != "" {
		images = append(images, esc(p.Image))
	}
	sale := price
	onSale := compare > price
	if onSale {
		sale = price
		price = compare
	}
	pct := 0
	if onSale {
		pct = int(math.Round((compare - sale) / compare * 100))
	}
	variations := []any{}
	if p.HasVariants && len(props) > 0 {
		variations = append(variations, map[string]any{"type": "button", "name": "الاختيار", "props": props})
	}
	q := quantity(av)
	url := esc(storeURL + "/product/" + p.ID)
	desc := esc(p.Description)
	m := map[string]any{
		"id": esc(p.ID), "number": esc(p.Number), "slug": esc(p.ID), "url": url, "name": esc(p.Name), "title": esc(p.Name),
		"description": desc, "short_description": desc, "meta_description": desc, "category": esc(p.Category), "type": esc(p.Category),
		// Themes read price as the old price and sale_price as what is paid when on sale.
		"price": price, "sale_price": sale, "compare_at_price": compare, "on_sale": onSale, "discount_percent": pct,
		"image": esc(p.Image), "thumb": esc(p.Image), "thumbnail": esc(p.Image), "images": images, "gallery": images,
		"available": available, "in_stock": available, "availability": av, "quantity": q, "stock": q, "total_quantity": q,
		"has_variants": p.HasVariants, "variants": variants, "variations": variations, "disable_orders_for_no_stock": true,
		"product_theme_data": map[string]any{"custom_badge_title": "", "card_description": desc, "small_description": desc},
	}
	return m
}

// Bindings turns a page into the identifiers of the contract (spec.go).
func Bindings(p Page) map[string]any {
	products := make([]any, 0, len(p.Products))
	for _, pr := range p.Products {
		products = append(products, productMap(pr, p.Store.URL))
	}
	categories := make([]any, 0, len(p.Categories))
	for _, c := range p.Categories {
		categories = append(categories, map[string]any{"id": esc(c.ID), "slug": esc(c.Slug), "url": esc(p.Store.URL + "/category/" + c.Slug),
			"name": esc(c.Name), "title": esc(c.Name), "description": esc(c.Description), "image": esc(c.Image), "thumb": esc(c.Image),
			"products_count": c.Products, "product_count": c.Products, "total_products": c.Products})
	}
	slides := make([]any, 0, len(p.Slides))
	for _, s := range p.Slides {
		slides = append(slides, map[string]any{"image": esc(s.Image), "mobile_image": esc(s.MobileImage), "alt": esc(s.Alt), "url": esc(s.URL)})
	}
	data := map[string]any{}
	for k, v := range p.ThemeData {
		if s, ok := v.(string); ok {
			data[k] = esc(s)
		} else {
			data[k] = v
		}
	}
	social := map[string]any{}
	for k, v := range p.Store.Social {
		social[esc(k)] = esc(v)
	}
	store := map[string]any{"name": esc(p.Store.Name), "slug": esc(p.Store.Slug), "url": esc(p.Store.URL), "logo": esc(p.Store.Logo), "bio": esc(p.Store.Bio),
		"announcement": "", // gone (owner, 2027-01-02); a saved theme may still ask for it
		"phone":        esc(p.Store.Phone), "whatsapp": esc(p.Store.WhatsApp), "currency": "ج.م",
		"email": esc(p.Store.Email), "address": esc(p.Store.Address), "shipping_policy": esc(p.Store.ShippingPolicy), "return_policy": esc(p.Store.ReturnPolicy), "social": social}
	store["whatsapp_url"] = ""
	if egypt.IsMobile(egypt.SignInPhone(p.Store.WhatsApp)) { // in any form the merchant saved it
		store["whatsapp_url"] = "https://wa.me/" + egypt.Intl(p.Store.WhatsApp)
	}
	base := esc(p.Store.URL)
	return map[string]any{
		"store": store, "shop": store, "products": products, "categories": categories, "slides": slides, "hero_slides": slides,
		"theme_data": data, "theme": map[string]any{"settings": data}, "currency": "ج.م",
		"links":   map[string]any{"home": base, "products": base + "/products", "cart": base + "/cart", "checkout": base + "/checkout", "track_order": base + "/track"},
		"section": map[string]any{},
	}
}

// ProductBinding is one product as templates see it (a landing page's product).
func ProductBinding(p Product, storeURL string) map[string]any { return productMap(p, storeURL) }
