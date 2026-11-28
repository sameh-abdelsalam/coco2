package themes

import (
	"errors"
	"fmt"
	"html"
	"math"
	"regexp"
	"strconv"
	"strings"
	"sync"

	"github.com/osteele/liquid"
)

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

type Store struct{ Name, Slug, URL, Logo, Bio, Announcement, Phone, WhatsApp string }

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
	available := false
	av := "sold_out"
	variants := []any{}
	props := []any{}
	for i, v := range p.Variants {
		if i == 0 || v.Price < price {
			price, compare = v.Price, v.CompareAt
		}
		if v.Availability != "sold_out" {
			available = true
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
	store := map[string]any{"name": esc(p.Store.Name), "slug": esc(p.Store.Slug), "url": esc(p.Store.URL), "logo": esc(p.Store.Logo), "bio": esc(p.Store.Bio),
		"announcement": esc(p.Store.Announcement), "phone": esc(p.Store.Phone), "whatsapp": esc(p.Store.WhatsApp), "currency": "ج.م"}
	base := esc(p.Store.URL)
	return map[string]any{
		"store": store, "shop": store, "products": products, "categories": categories, "slides": slides, "hero_slides": slides,
		"theme_data": data, "theme": map[string]any{"settings": data}, "currency": "ج.م",
		"links":   map[string]any{"home": base, "products": base + "/products", "cart": base + "/cart", "checkout": base + "/checkout", "track_order": base + "/track"},
		"section": map[string]any{},
	}
}

var (
	engineOnce sync.Once
	engine     *liquid.Engine
)

func money(v any) string {
	f, _ := strconv.ParseFloat(fmt.Sprint(v), 64)
	whole := strconv.FormatFloat(math.Round(f*100)/100, 'f', -1, 64)
	intPart, frac, _ := strings.Cut(whole, ".")
	neg := strings.HasPrefix(intPart, "-")
	intPart = strings.TrimPrefix(intPart, "-")
	var b strings.Builder
	for i, r := range intPart {
		if i > 0 && (len(intPart)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(r)
	}
	out := b.String()
	if frac != "" {
		out += "." + frac
	}
	if neg {
		out = "-" + out
	}
	return out + " ج.م"
}

func getEngine() *liquid.Engine {
	engineOnce.Do(func() {
		engine = liquid.NewEngine()
		engine.RegisterFilter("money", money)
		engine.RegisterFilter("imgs", func(v any) any { return v })
		// where: the items whose field equals the value (or is truthy when no value is given).
		engine.RegisterFilter("where", func(list []any, key string, value any) []any {
			out := []any{}
			for _, it := range list {
				m, ok := it.(map[string]any)
				if !ok {
					continue
				}
				v, has := m[key]
				if value == nil {
					if has && v != nil && v != false && v != "" {
						out = append(out, it)
					}
				} else if fmt.Sprint(v) == fmt.Sprint(value) {
					out = append(out, it)
				}
			}
			return out
		})
	})
	return engine
}

// MaxTemplate is the largest template accepted.
const MaxTemplate = 200 << 10

// Trust says who wrote a template: koko's own vetted themes may keep their inline handlers;
// merchants and AI tools may not.
type Trust int

const (
	Untrusted Trust = iota
	Trusted
)

var (
	scriptTag  = regexp.MustCompile(`(?i)<\s*(script|iframe|object|embed|base|meta)\b`)
	inlineOn   = regexp.MustCompile(`(?i)\son[a-z]+\s*=`)
	jsURL      = regexp.MustCompile(`(?i)(javascript|vbscript)\s*:`)
	dataHTML   = regexp.MustCompile(`(?i)data\s*:\s*text/html`)
	ErrInvalid = errors.New("invalid template")
)

// Check refuses a template that is too big, carries scripts (for untrusted authors) or does not
// parse. The message says exactly what to fix, so an AI tool can correct it on its own.
func Check(source string, trust Trust) error {
	if len(source) > MaxTemplate {
		return fmt.Errorf("%w: القالب أكبر من 200 كيلوبايت", ErrInvalid)
	}
	if trust == Untrusted {
		switch {
		case scriptTag.MatchString(source):
			return fmt.Errorf("%w: الوسوم script وiframe وobject وembed وbase وmeta غير مسموحة. استخدم data-koko-* للتفاعل", ErrInvalid)
		case inlineOn.MatchString(source):
			return fmt.Errorf("%w: السمات on...= (مثل onclick) غير مسموحة. استخدم data-koko-* للتفاعل", ErrInvalid)
		case jsURL.MatchString(source) || dataHTML.MatchString(source):
			return fmt.Errorf("%w: روابط javascript: وdata:text/html غير مسموحة", ErrInvalid)
		}
	}
	if _, err := getEngine().ParseString(expandLiquid(source)); err != nil {
		return fmt.Errorf("%w: خطأ في صياغة Liquid: %s", ErrInvalid, err.Error())
	}
	return nil
}

// Render renders one template with the page's bindings and the section's own settings.
func Render(source string, b map[string]any, section map[string]any) (string, error) {
	tpl, err := getEngine().ParseString(expandLiquid(source))
	if err != nil {
		return "", fmt.Errorf("%w: %s", ErrInvalid, err.Error())
	}
	local := make(map[string]any, len(b)+1)
	for k, v := range b {
		local[k] = v
	}
	if section != nil {
		local["section"] = section
	}
	out, rerr := tpl.RenderString(local)
	if rerr != nil {
		return "", rerr
	}
	return out, nil
}
