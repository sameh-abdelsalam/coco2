package storeimport

import (
	"encoding/json"
	"html"
	"net/url"
	"slices"
	"strings"

	xhtml "golang.org/x/net/html"
)

// productOf reads the product a page shows, from the fullest data it carries: Easy Orders' own,
// then the data written for Google (JSON-LD, then microdata, which Odoo uses), then the share tags.
// A page that shows no product gives an empty one.
func productOf(p page, at *url.URL) Product {
	for _, read := range []func(page) Product{easyProduct, ldProduct, microProduct, shareProduct} {
		one := read(p)
		if one.Name == "" || len(one.Variants) == 0 {
			continue
		}
		if one.Currency == "" {
			one.Currency = p.currency()
		}
		if one.Description == "" {
			one.Description = p.first("og:description", "description")
		}
		one.Pictures = append(one.Pictures, p.meta["og:image"]...)
		for i, l := range one.Pictures {
			one.Pictures[i] = absolute(at, l)
		}
		for i := range one.Variants {
			one.Variants[i].Picture = absolute(at, one.Variants[i].Picture)
		}
		return one
	}
	return Product{}
}

func absolute(at *url.URL, link string) string {
	if link == "" || at == nil {
		return link
	}
	u, err := at.Parse(strings.TrimSpace(link))
	if err != nil {
		return ""
	}
	return u.String()
}

func (p page) currency() string {
	if c := p.first("product:price:currency", "og:price:currency"); c != "" {
		return c
	}
	for _, one := range ldNodes(p.ld) {
		if c := text(offersOf(one)["priceCurrency"]); c != "" {
			return c
		}
	}
	return ""
}

// ---- Easy Orders ----

// easyItem is a product as the platform writes it, on its page and in its list (easyorders.go).
type easyItem struct {
	Name        string
	Price       float64
	Sale        float64 `json:"sale_price"`
	Description string
	Sku         string
	Thumb       string
	Images      []string
	Quantity    int
	Track       bool   `json:"track_stock"`
	StopAtZero  bool   `json:"disable_orders_for_no_stock"`
	MetaText    string `json:"meta_description"`
	Categories  []struct{ Name string }
	Variations  []struct {
		Name  string
		Props []struct{ Name, Value string }
	}
	Variants []struct {
		Price    float64
		Sale     float64 `json:"sale_price"`
		Quantity int
		Sku      string
		Taager   string `json:"taager_code"` // where the list keeps the code
		Props    []struct {
			Variation string
			Name      string `json:"variation_prop"`
		} `json:"variation_props"`
	}
}

func easyProduct(p page) Product {
	if p.next == "" {
		return Product{}
	}
	var in struct {
		Props struct {
			PageProps struct{ Product *easyItem } `json:"pageProps"`
		}
	}
	if decode([]byte(p.next), &in) != nil || in.Props.PageProps.Product == nil {
		return Product{}
	}
	return in.Props.PageProps.Product.product()
}

func (e easyItem) product() Product {
	// An uncounted product, or one that keeps selling at zero, has no stock to copy.
	stock := func(n int) *int {
		if !e.Track || (n <= 0 && !e.StopAtZero) {
			return nil
		}
		return &n
	}
	out := Product{Name: e.Name, Code: e.Sku, Description: plainText(e.Description), SeoDescription: e.MetaText, Pictures: append([]string{e.Thumb}, e.Images...)}
	if len(e.Categories) > 0 {
		out.Category = e.Categories[0].Name
	}
	for _, v := range e.Variants {
		code := v.Sku
		if code == "" {
			code = v.Taager
		}
		one := Variant{Code: code, Stock: stock(v.Quantity)}
		one.Price, one.CompareAt = salePrice(v.Price, v.Sale)
		var names []string
		for _, prop := range v.Props {
			names = append(names, prop.Name)
			for _, group := range e.Variations {
				for _, choice := range group.Props {
					if group.Name == prop.Variation && choice.Name == prop.Name && strings.HasPrefix(choice.Value, "https://") {
						one.Picture = choice.Value
					}
				}
			}
		}
		one.Name = strings.Join(names, " / ")
		out.Variants = append(out.Variants, one)
	}
	if len(e.Variants) == 0 {
		one := Variant{Stock: stock(e.Quantity)}
		one.Price, one.CompareAt = salePrice(e.Price, e.Sale)
		out.Variants = []Variant{one}
	}
	return out
}

// ---- JSON-LD (schema.org) ----

type node = map[string]any

func ldNodes(blocks []string) []node {
	var out []node
	var open func(v any)
	open = func(v any) {
		switch v := v.(type) {
		case []any:
			for _, one := range v {
				open(one)
			}
		case node:
			out = append(out, v)
			open(v["@graph"])
			open(v["mainEntity"])
		}
	}
	for _, b := range blocks {
		// Real pages carry raw line breaks inside texts, which JSON does not allow.
		b = strings.Map(func(r rune) rune {
			if r < ' ' {
				return ' '
			}
			return r
		}, b)
		var v any
		if json.Unmarshal([]byte(b), &v) == nil {
			open(v)
		}
	}
	return out
}

func isType(n node, name string) bool {
	for _, t := range list(n["@type"]) {
		if s := text(t); s == name || strings.HasSuffix(s, "/"+name) {
			return true
		}
	}
	return false
}

func ldProduct(p page) Product {
	nodes := ldNodes(p.ld)
	for _, n := range nodes {
		if !isType(n, "Product") && !isType(n, "ProductGroup") {
			continue
		}
		out := Product{Name: text(n["name"]), Code: text(first(n["sku"], n["mpn"], n["productGroupID"])), Description: plainText(text(n["description"])),
			Category: categoryOf(n, nodes), Pictures: pictures(n["image"])}
		for _, child := range list(n["hasVariant"]) {
			c, ok := child.(node)
			if !ok {
				continue
			}
			v, currency := offered(c)
			out.Currency = currency
			var names []string
			for _, key := range []string{"color", "size", "pattern", "material"} {
				if s := text(c[key]); s != "" {
					names = append(names, s)
				}
			}
			if v.Name = strings.Join(names, " / "); v.Name == "" {
				v.Name = strings.Trim(strings.TrimPrefix(text(c["name"]), out.Name), " -/|,")
			}
			v.Code = text(c["sku"])
			if pics := pictures(c["image"]); len(pics) > 0 {
				v.Picture = pics[0]
				out.Pictures = append(out.Pictures, pics[0])
			}
			out.Variants = append(out.Variants, v)
		}
		if len(out.Variants) == 0 {
			v, currency := offered(n)
			if v.CompareAt == 0 {
				v.CompareAt = number(p.first("product:original_price:amount", "product:price:amount"))
			}
			out.Currency, out.Variants = currency, []Variant{v}
		}
		if out.Name != "" && out.Variants[0].Price > 0 {
			return out
		}
	}
	return Product{}
}

// categoryOf is the product's own category, or the step before it in the page's path.
func categoryOf(n node, nodes []node) string {
	if c := text(n["category"]); c != "" {
		parts := strings.Split(c, ">")
		return parts[len(parts)-1]
	}
	for _, b := range nodes {
		if !isType(b, "BreadcrumbList") {
			continue
		}
		if steps := list(b["itemListElement"]); len(steps) > 2 {
			if s, ok := steps[len(steps)-2].(node); ok {
				if name := text(s["name"]); name != "" {
					return name
				}
				if item, ok := s["item"].(node); ok {
					return text(item["name"])
				}
			}
		}
	}
	return ""
}

// offersOf is the offer that carries the price: the first one, inside an AggregateOffer too.
func offersOf(n node) node {
	for _, o := range list(n["offers"]) {
		one, ok := o.(node)
		if !ok {
			continue
		}
		if inside := offersOf(one); inside != nil {
			return inside
		}
		return one
	}
	return nil
}

func offered(n node) (Variant, string) {
	o := offersOf(n)
	v := Variant{Price: amount(first(o["price"], o["lowPrice"]))}
	currency := text(o["priceCurrency"])
	for _, s := range list(o["priceSpecification"]) {
		spec, ok := s.(node)
		if !ok {
			continue
		}
		price := amount(first(spec["price"], spec["minPrice"]))
		if currency == "" {
			currency = text(spec["priceCurrency"])
		}
		if kind := text(spec["priceType"]); strings.Contains(kind, "ListPrice") || strings.Contains(kind, "StrikethroughPrice") {
			v.CompareAt = price
		} else if v.Price == 0 {
			v.Price = price
		}
	}
	state := text(o["availability"])
	available := !strings.Contains(state, "OutOfStock") && !strings.Contains(state, "SoldOut") && !strings.Contains(state, "Discontinued")
	var count *int
	if level, ok := o["inventoryLevel"].(node); ok {
		if q, ok := level["value"].(float64); ok {
			whole := int(q)
			count = &whole
		}
	}
	v.Stock = stockOf(available, count)
	return v, currency
}

func pictures(v any) []string {
	var out []string
	for _, i := range list(v) {
		if n, ok := i.(node); ok {
			i = first(n["url"], n["contentUrl"], n["@id"])
		}
		if s := text(i); s != "" {
			out = append(out, s)
		}
	}
	return out
}

func list(v any) []any {
	switch v := v.(type) {
	case nil:
		return nil
	case []any:
		return v
	default:
		return []any{v}
	}
}

// text is a value written as text; "&amp;" inside JSON-LD is a common mistake of store builders.
func text(v any) string {
	switch v := v.(type) {
	case string:
		return strings.TrimSpace(html.UnescapeString(v))
	case []any:
		if len(v) > 0 {
			return text(v[0])
		}
	case node:
		return text(first(v["name"], v["@value"]))
	}
	return ""
}

func amount(v any) float64 {
	if f, ok := v.(float64); ok {
		return f
	}
	return number(text(v))
}

// ---- microdata (Odoo) ----

var microKeys = map[string]bool{"name": true, "price": true, "priceCurrency": true, "listPrice": true, "sku": true, "description": true, "image": true, "availability": true}

func microProduct(p page) Product {
	if p.root == nil {
		return Product{}
	}
	props := microProps(p.root)
	var photos []string
	var choices optionGroups
	walk(p.root, func(n *xhtml.Node) {
		if attr(n, "id") == "o-carousel-product" {
			walk(n, func(i *xhtml.Node) {
				if src := attr(i, "src"); i.Data == "img" && strings.Contains(src, "/image_1") && !strings.Contains(src, "/image_128") {
					photos = append(photos, src)
				}
			})
		}
		choices.see(n)
	})
	price := number(props["price"])
	if props["name"] == "" || price <= 0 {
		return Product{}
	}
	out := Product{Name: props["name"], Code: props["sku"], Currency: props["priceCurrency"], Description: props["description"], Pictures: append([]string{props["image"]}, photos...)}
	available := !strings.Contains(props["availability"], "OutOfStock")
	base := Variant{Price: price, CompareAt: number(props["listPrice"]), Stock: stockOf(available, nil)}
	out.Variants, out.Cut = choices.variants(base)
	return out
}

// microProps are the product's own values. The path of the page, the brand and the reviews are things
// with a name too (scopes of their own), so only the product's element is read, with its offer; the
// whole page is read when nothing on it is marked as a product.
func microProps(root *xhtml.Node) map[string]string {
	var product *xhtml.Node
	walk(root, func(n *xhtml.Node) {
		if product == nil && strings.HasSuffix(attr(n, "itemtype"), "schema.org/Product") {
			product = n
		}
	})
	props := map[string]string{}
	var read func(n *xhtml.Node)
	read = func(n *xhtml.Node) {
		key := attr(n, "itemprop")
		if product != nil && n != product && key != "offers" && hasAttr(n, "itemscope") {
			return
		}
		if microKeys[key] && props[key] == "" {
			for _, value := range []string{attr(n, "content"), attr(n, "href"), attr(n, "src"), textOf(n)} {
				if value != "" {
					props[key] = value
					break
				}
			}
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			read(c)
		}
	}
	if product != nil {
		read(product)
	} else {
		read(root)
	}
	return props
}

// optionGroups are the choices an Odoo page offers: each attribute with its values, and what a
// value adds to the price.
type optionGroups []optionGroup

type optionGroup struct {
	name   string
	values []optionValue
}

type optionValue struct {
	name   string
	extra  float64
	chosen bool
}

func (g *optionGroups) see(n *xhtml.Node) {
	group, name := attr(n, "data-attribute_name"), attr(n, "data-value_name")
	if group == "" || name == "" {
		return
	}
	at, all := -1, 0
	for i, had := range *g {
		all += len(had.values)
		if had.name == group {
			at = i
			if slices.ContainsFunc(had.values, func(v optionValue) bool { return v.name == name }) {
				return
			}
		}
	}
	if all >= 5*maxVariants {
		return // no real product has so many choices
	}
	v := optionValue{name: name, chosen: hasAttr(n, "checked") || hasAttr(n, "selected")}
	around := n
	if n.Data == "input" {
		for up := n.Parent; up != nil && up.Data != "ul"; up = up.Parent {
			if around = up; up.Data == "label" || up.Data == "li" {
				break
			}
		}
	}
	walk(around, func(i *xhtml.Node) {
		if strings.Contains(attr(i, "class"), "variant_price_extra") && v.extra == 0 {
			walk(i, func(c *xhtml.Node) {
				if strings.Contains(attr(c, "class"), "oe_currency_value") {
					v.extra = number(textOf(c))
				}
			})
			if strings.Contains(textOf(i), "- ") {
				v.extra = -v.extra
			}
		}
	})
	if at >= 0 {
		(*g)[at].values = append((*g)[at].values, v)
		return
	}
	*g = append(*g, optionGroup{group, []optionValue{v}})
}

// variants is every combination of the choices. The page's price is that of the chosen values.
func (g optionGroups) variants(base Variant) (out []Variant, cut bool) {
	out = []Variant{base}
	for _, group := range g {
		if len(group.values) < 2 {
			continue
		}
		if len(out)*len(group.values) > maxVariants {
			return out, true
		}
		var chosen float64
		for _, v := range group.values {
			if v.chosen {
				chosen = v.extra
			}
		}
		var next []Variant
		for _, had := range out {
			for _, v := range group.values {
				one := had
				one.Name = strings.TrimPrefix(had.Name+" / "+v.name, " / ")
				one.Price += v.extra - chosen
				if one.CompareAt > 0 {
					one.CompareAt += v.extra - chosen
				}
				next = append(next, one)
			}
		}
		out = next
	}
	return out, false
}

// ---- share tags (Open Graph) ----

func shareProduct(p page) Product {
	price := number(p.first("product:sale_price:amount", "product:price:amount", "og:price:amount"))
	if price <= 0 {
		return Product{}
	}
	state := strings.ToLower(p.first("product:availability", "og:availability"))
	available := !strings.Contains(state, "out") && state != "oos"
	return Product{Name: p.first("og:title", "twitter:title"), Code: p.first("product:retailer_item_id"),
		Variants: []Variant{{Price: price, CompareAt: number(p.first("product:original_price:amount", "product:price:amount")), Stock: stockOf(available, nil)}}}
}
