package storefront

import (
	"slices"
	"sort"
	"strings"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/platform/money"
)

// What a store may show of the catalog. Purchase cost, exact stock (except
// the last few pieces, when a cart asks for more) and hidden or draft records
// never leave the server: each public type lists exactly what is sent.

// Category is a published category.
type Category struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Description string `json:"description,omitempty"`
	Image       string `json:"image,omitempty"`
	Count       int    `json:"count"` // its published products
	// Its newest products, when asked for (?products=): the store's home shows a few of each.
	Products []Product `json:"products,omitempty"`
}

// Availability of a variant: in stock, a few left, or sold out.
const (
	InStock  = "in_stock"
	LowStock = "low_stock"
	SoldOut  = "sold_out"
)

// Variant is one buyable choice of a product (a product without variants has one, unnamed).
type Variant struct {
	ID             string          `json:"id"`
	Name           string          `json:"name"`
	Price          money.Piasters  `json:"price"`
	CompareAtPrice *money.Piasters `json:"compareAtPrice,omitempty"`
	Image          string          `json:"image,omitempty"`
	Availability   string          `json:"availability"`
}

// Product is a published product.
type Product struct {
	ID          string                    `json:"id"`
	Number      string                    `json:"number"`
	Name        string                    `json:"name"`
	Category    string                    `json:"category"`
	Description string                    `json:"description,omitempty"`
	Image       string                    `json:"image,omitempty"`
	Images      []string                  `json:"images"`
	HasVariants bool                      `json:"hasVariants"`
	Variants    []Variant                 `json:"variants"`
	PriceFrom   money.Piasters            `json:"priceFrom"`
	Available   bool                      `json:"available"`
	StorePage   *catalog.ProductStorePage `json:"storePage,omitempty"`
}

func availability(stock int) string {
	switch {
	case stock <= 0:
		return SoldOut
	case stock <= catalog.LowStockLimit:
		return LowStock
	default:
		return InStock
	}
}

// publishedProduct / publishedCategory: only the published state (or the empty state older
// rows carry) shows; a typo'd or archived status must not leak into the store.
func publishedProduct(p catalog.Product) bool { return p.Status == "" || p.Status == "published" }
func publishedCategory(c catalog.Category) bool {
	return c.Status == "" || c.Status == "published"
}

func publicCategories(all []catalog.Category) []Category {
	out := []Category{}
	for _, c := range all {
		if !publishedCategory(c) {
			continue
		}
		out = append(out, Category{ID: c.ID, Name: c.Name, Slug: c.Slug, Description: c.Description, Image: c.Image})
	}
	return out
}

// hiddenCategoryNames lists the hidden categories; products of a hidden category are not shown
// either.
func hiddenCategoryNames(all []catalog.Category) map[string]bool {
	hidden := map[string]bool{}
	for _, c := range all {
		if !publishedCategory(c) {
			hidden[c.Name] = true
		}
	}
	return hidden
}

// categoryCounts is how many published products each visible category holds. The theme shows it
// as the category's product count, so it counts the whole catalog, never one page of it.
func categoryCounts(products []catalog.Product, categories []catalog.Category) map[string]int {
	hidden := hiddenCategoryNames(categories)
	counts := map[string]int{}
	for _, p := range products {
		if publishedProduct(p) && !hidden[p.Category] {
			counts[p.Category]++
		}
	}
	return counts
}

func publicProduct(p catalog.Product) Product {
	out := Product{ID: p.ID, Number: p.Number, Name: p.Name, Category: p.Category, Description: p.Description, Image: p.Image,
		Images: append([]string{}, p.Images...), HasVariants: p.HasVariants != nil && *p.HasVariants, StorePage: p.StorePage, Variants: []Variant{}}
	if out.Image == "" && len(out.Images) > 0 {
		out.Image = out.Images[0]
	}
	for _, v := range p.Variants {
		pv := Variant{ID: v.ID, Name: v.Name, Price: v.Price, CompareAtPrice: v.CompareAtPrice, Image: v.Image, Availability: availability(v.Stock)}
		out.Variants = append(out.Variants, pv)
		if pv.Availability != SoldOut {
			out.Available = true
		}
	}
	// PriceFrom is the cheapest price a customer can actually pay: a sold-out variant's
	// lower price must not headline the card.
	for _, v := range out.Variants {
		if out.Available && v.Availability == SoldOut {
			continue
		}
		if out.PriceFrom == 0 || v.Price < out.PriceFrom {
			out.PriceFrom = v.Price
		}
	}
	return out
}

// ProductQuery filters and pages the product list.
type ProductQuery struct {
	Category string // category name or slug
	Search   string
	Sort     string // newest (default) | price_asc | price_desc
	// The lowest price of the product, both ends included; 0 is no limit.
	MinPrice, MaxPrice money.Piasters
	Page               int
	Limit              int
	// all returns every product in one page (the product feed); never set from a request.
	all bool
	// categoryName is one category by its exact name (theme pages); never set from a request.
	categoryName string
	// texts are the products' folded search texts (catalogSnapshot); nil makes them as needed.
	texts func() []string
}

// ProductPage is one page of products with the total count.
type ProductPage struct {
	Data  []Product `json:"data"`
	Page  int       `json:"page"`
	Limit int       `json:"limit"`
	Total int       `json:"total"`
}

// foldSearch makes Arabic search forgiving: Arabic-Indic digits, ة/ه, ي/ى and hamza forms
// match however the customer typed them.
func foldSearch(s string) string {
	return strings.Map(func(r rune) rune {
		switch {
		case r >= '٠' && r <= '٩':
			return '0' + (r - '٠')
		case r == 'ة':
			return 'ه'
		case r == 'ى' || r == 'ئ':
			return 'ي'
		case r == 'ؤ':
			return 'و'
		case r == 'إ' || r == 'أ' || r == 'آ':
			return 'ا'
		case r == 'ـ' || (r >= '\u064B' && r <= '\u065F') || r == '\u0670': // diacritics
			return -1
		}
		return r
	}, strings.ToLower(strings.TrimSpace(s)))
}

// searchText is everything a customer may search a product by.
func searchText(p catalog.Product) string {
	parts := []string{p.Name, p.Description, p.Code, p.Number, p.Category}
	for _, v := range p.Variants {
		parts = append(parts, v.Name, v.SKU)
	}
	return strings.Join(parts, " ")
}

func searchTexts(products []catalog.Product) []string {
	out := make([]string, len(products))
	for i := range products {
		out[i] = foldSearch(searchText(products[i]))
	}
	return out
}

// hasWords reports whether the text holds every word, in any order.
func hasWords(text string, words []string) bool {
	for _, w := range words {
		if !strings.Contains(text, w) {
			return false
		}
	}
	return true
}

// maxPage is the most products one answer carries.
const maxPage = 500

func listProducts(products []catalog.Product, categories []catalog.Category, q ProductQuery) ProductPage {
	hidden := hiddenCategoryNames(categories)
	catName := q.categoryName
	if q.Category != "" {
		for _, c := range categories {
			if c.Slug == q.Category || c.Name == q.Category || c.ID == q.Category {
				catName = c.Name
			}
		}
		if catName == "" {
			catName = q.Category
		}
	}
	words := strings.Fields(foldSearch(q.Search))
	texts := []string{}
	if len(words) > 0 {
		if q.texts != nil {
			texts = q.texts()
		} else {
			texts = searchTexts(products)
		}
	}
	// Only the page asked for is made public products: making the whole catalog for each visitor was
	// over a third of the API's work (crowd test 2026-12-26).
	list := []int{}
	for i := range products {
		p := &products[i]
		if !publishedProduct(*p) || hidden[p.Category] || (catName != "" && p.Category != catName) {
			continue
		}
		if len(words) > 0 && !hasWords(texts[i], words) {
			continue
		}
		list = append(list, i)
	}
	sorted := q.Sort == "price_asc" || q.Sort == "price_desc"
	if sorted || q.MinPrice > 0 || q.MaxPrice > 0 {
		price := map[int]money.Piasters{}
		for _, i := range list {
			price[i] = publicProduct(products[i]).PriceFrom
		}
		list = slices.DeleteFunc(list, func(i int) bool { return price[i] < q.MinPrice || (q.MaxPrice > 0 && price[i] > q.MaxPrice) })
		if sorted {
			sort.SliceStable(list, func(i, j int) bool {
				if q.Sort == "price_desc" {
					i, j = j, i
				}
				return price[list[i]] < price[list[j]]
			})
		}
	}
	if q.all {
		q.Limit = max(len(list), 1)
	} else if q.Limit < 1 || q.Limit > maxPage {
		q.Limit = 24
	}
	if q.Page < 1 {
		q.Page = 1
	}
	page := ProductPage{Page: q.Page, Limit: q.Limit, Total: len(list), Data: []Product{}}
	// A page past the last one is empty. Comparing against the last page (rather than slicing at
	// (page-1)*limit, which a page number big enough — the products handler caps nothing — can
	// overflow into a negative start and panic, or wrap around and answer with another page's
	// data) keeps every page number safe.
	if q.Page <= (len(list)+q.Limit-1)/q.Limit {
		start := (q.Page - 1) * q.Limit
		for _, i := range list[start:min(start+q.Limit, len(list))] {
			page.Data = append(page.Data, publicProduct(products[i]))
		}
	}
	return page
}

// findProduct returns a published product by id or number, or false.
func findProduct(products []catalog.Product, categories []catalog.Category, ref string) (catalog.Product, bool) {
	hidden := hiddenCategoryNames(categories)
	for _, p := range products {
		if (p.ID == ref || p.Number == ref) && publishedProduct(p) && !hidden[p.Category] {
			return p, true
		}
	}
	return catalog.Product{}, false
}
