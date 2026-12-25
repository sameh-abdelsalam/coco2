package storeimport

import (
	"bytes"
	"context"
	"encoding/json"
	"html"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

// ---- Shopify: its public Storefront API, which answers without a key ----

const shopifyQuery = `query($after: String) {
  products(first: 20, after: $after, sortKey: ID) {
    pageInfo { hasNextPage endCursor }
    nodes {
      handle title descriptionHtml productType
      seo { title description }
      collections(first: 1) { nodes { title } }
      images(first: 10) { nodes { url } }
      variants(first: 101) { nodes {
        sku availableForSale weight weightUnit
        image { url } price { amount currencyCode } compareAtPrice { amount }
        selectedOptions { name value }
      } }
    }
  }
}`

type shopifyMoney struct {
	Amount       string `json:"amount"`
	CurrencyCode string `json:"currencyCode"`
}

type shopifyAnswer struct {
	Data struct {
		Products struct {
			PageInfo struct {
				HasNextPage bool   `json:"hasNextPage"`
				EndCursor   string `json:"endCursor"`
			} `json:"pageInfo"`
			Nodes []struct {
				Handle      string `json:"handle"`
				Title       string `json:"title"`
				Description string `json:"descriptionHtml"`
				Type        string `json:"productType"`
				Seo         struct{ Title, Description string }
				Collections struct{ Nodes []struct{ Title string } }
				Images      struct{ Nodes []struct{ URL string } }
				Variants    struct {
					Nodes []struct {
						Sku             string
						Available       bool `json:"availableForSale"`
						Weight          float64
						WeightUnit      string
						Image           *struct{ URL string }
						Price           shopifyMoney
						CompareAt       *shopifyMoney `json:"compareAtPrice"`
						SelectedOptions []struct{ Name, Value string }
					}
				}
			} `json:"nodes"`
		} `json:"products"`
	} `json:"data"`
}

func readShopify(ctx context.Context, s *site, task string) (batch, error) {
	vars := map[string]any{"after": nil}
	if task != "" {
		vars["after"] = task
	}
	body, _ := json.Marshal(map[string]any{"query": shopifyQuery, "variables": vars})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.url("/api/2026-10/graphql.json"), bytes.NewReader(body))
	if err != nil {
		return batch{}, errAddress
	}
	req.Header.Set("Content-Type", "application/json")
	a, err := s.do(req, maxPage)
	if err != nil {
		return batch{}, err
	}
	var in shopifyAnswer
	if decode(a.body, &in) != nil || in.Data.Products.Nodes == nil {
		return batch{}, errNotStore
	}
	var out batch
	for _, n := range in.Data.Products.Nodes {
		p := Product{Name: n.Title, Link: s.url("/products/" + url.PathEscape(n.Handle)), Description: plainText(n.Description),
			Category: n.Type, SeoTitle: n.Seo.Title, SeoDescription: n.Seo.Description}
		if p.Category == "" && len(n.Collections.Nodes) > 0 {
			p.Category = n.Collections.Nodes[0].Title
		}
		for _, i := range n.Images.Nodes {
			p.Pictures = append(p.Pictures, i.URL)
		}
		for _, v := range n.Variants.Nodes {
			p.Currency = v.Price.CurrencyCode
			var names []string
			for _, o := range v.SelectedOptions {
				if o.Value != "Default Title" {
					names = append(names, o.Value)
				}
			}
			one := Variant{Name: strings.Join(names, " / "), Code: v.Sku, Price: number(v.Price.Amount), Stock: stockOf(v.Available, nil)}
			if v.CompareAt != nil {
				one.CompareAt = number(v.CompareAt.Amount)
			}
			if v.Image != nil && one.Name != "" {
				one.Picture = v.Image.URL
			}
			if p.Weight == 0 {
				p.Weight = grams(v.Weight, v.WeightUnit)
			}
			p.Variants = append(p.Variants, one)
		}
		out.add(p)
	}
	if page := in.Data.Products.PageInfo; page.HasNextPage && page.EndCursor != "" && page.EndCursor != task {
		out.todo = []string{page.EndCursor}
	}
	return out, nil
}

// ---- WooCommerce: its public Store API ----

const wooPath = "/wp-json/wc/store/v1/products?"

type wooProduct struct {
	ID          int    `json:"id"`
	Parent      int    `json:"parent"`
	Name        string `json:"name"`
	Type        string `json:"type"`
	Permalink   string `json:"permalink"`
	Sku         string `json:"sku"`
	Short       string `json:"short_description"`
	Description string `json:"description"`
	Variation   string `json:"variation"`
	Prices      struct {
		Price    string `json:"price"`
		Regular  string `json:"regular_price"`
		Currency string `json:"currency_code"`
		Minor    int    `json:"currency_minor_unit"`
	} `json:"prices"`
	Images     []struct{ Src string }  `json:"images"`
	Categories []struct{ Name string } `json:"categories"`
	Tags       []struct{ Name string } `json:"tags"`
	Attributes []struct {
		Name  string
		Terms []struct{ Name, Slug string }
	} `json:"attributes"`
	Variations []struct {
		ID         int
		Attributes []struct{ Name, Value string }
	} `json:"variations"`
	InStock bool `json:"is_in_stock"`
	Left    *int `json:"low_stock_remaining"`
}

func (w wooProduct) variant() Variant {
	minor := math.Pow10(w.Prices.Minor)
	price, regular := number(w.Prices.Price)/minor, number(w.Prices.Regular)/minor
	return Variant{Code: w.Sku, Price: price, CompareAt: regular, Stock: stockOf(w.InStock, w.Left)}
}

func readWoo(ctx context.Context, s *site, task string) (batch, error) {
	page, err := pageOf(task)
	if err != nil {
		return batch{}, err
	}
	const perPage = 20
	var in []wooProduct
	h, err := s.json(ctx, wooPath+"orderby=id&order=asc&per_page="+strconv.Itoa(perPage)+"&page="+strconv.Itoa(page), &in)
	if err != nil {
		return batch{}, err
	}
	if in == nil {
		return batch{}, errNotStore
	}
	found := make([]Product, len(in))
	failed := make([]bool, len(in))
	each(len(in), func(i int) { found[i], failed[i] = wooRead(ctx, s, in[i]) })
	out := batch{missed: count(failed)}
	for _, p := range found {
		out.add(p)
	}
	if page == 1 {
		total, _ := strconv.Atoi(h.Get("X-WP-TotalPages"))
		out.pages(total, perPage)
	}
	return out, nil
}

// wooRead is the whole product; failed when its options' prices could not be read, since it would be wrong without them.
func wooRead(ctx context.Context, s *site, w wooProduct) (_ Product, failed bool) {
	p := Product{Name: html.UnescapeString(w.Name), Link: w.Permalink, Code: w.Sku, Currency: w.Prices.Currency, Description: plainText(w.Description)}
	if p.Description == "" {
		p.Description = plainText(w.Short)
	}
	if len(w.Categories) > 0 {
		p.Category = html.UnescapeString(w.Categories[0].Name)
	}
	for _, t := range w.Tags {
		p.Keywords = append(p.Keywords, html.UnescapeString(t.Name))
	}
	for _, i := range w.Images {
		p.Pictures = append(p.Pictures, i.Src)
	}
	if len(w.Variations) == 0 {
		p.Variants = []Variant{w.variant()}
		return p, false
	}

	p.Cut = len(w.Variations) > maxVariants // the prices below come 100 at a time
	names := map[int]string{}
	for _, v := range w.Variations {
		var parts []string
		for _, a := range v.Attributes {
			if a.Value != "" {
				parts = append(parts, w.termName(a.Name, a.Value))
			}
		}
		names[v.ID] = strings.Join(parts, " / ")
	}
	var priced []wooProduct
	if _, err := s.json(ctx, wooPath+"type=variation&per_page=100&parent="+strconv.Itoa(w.ID), &priced); err != nil {
		return Product{}, true
	}
	for _, v := range priced {
		one := v.variant()
		if one.Name = names[v.ID]; one.Name == "" {
			one.Name = html.UnescapeString(v.Variation)
		}
		if len(v.Images) > 0 {
			one.Picture = v.Images[0].Src
		}
		p.Variants = append(p.Variants, one)
	}
	return p, false
}

// termName is the shown name of an attribute value, which variations give as its address form.
func (w wooProduct) termName(attribute, slug string) string {
	for _, a := range w.Attributes {
		if a.Name == attribute {
			for _, t := range a.Terms {
				if strings.EqualFold(t.Slug, slug) {
					return html.UnescapeString(t.Name)
				}
			}
		}
	}
	if name, err := url.PathUnescape(slug); err == nil {
		slug = name
	}
	return slug
}

// ---- YouCan: the store's own product list ----

type youCanAnswer struct {
	Data []struct {
		Name        string
		Slug        string
		Description string
		Price       float64
		CompareAt   float64 `json:"compare_at_price"`
		HasVariants bool    `json:"has_variants"`
		Meta        struct{ Title, Description string }
		Images      []struct{ URL string }
		Categories  []struct{ Name string }
		Variants    []struct {
			Values    []string
			Price     float64
			CompareAt float64 `json:"compare_at_price"`
			Sku       string
			Image     struct{ URL string }
		}
	} `json:"data"`
	Meta struct {
		Pagination struct {
			TotalPages int `json:"total_pages"`
			PerPage    int `json:"per_page"`
		}
	} `json:"meta"`
}

func readYouCan(ctx context.Context, s *site, task string) (batch, error) {
	page, err := pageOf(task)
	if err != nil {
		return batch{}, err
	}
	var in youCanAnswer
	if _, err := s.json(ctx, "/api/products?include=variants,categories,images&page="+strconv.Itoa(page), &in); err != nil {
		return batch{}, err
	}
	if in.Data == nil || in.Meta.Pagination.TotalPages == 0 {
		return batch{}, errNotStore
	}
	var out batch // the list does not name its currency: the answer's own currency says it (Handler)
	for _, n := range in.Data {
		p := Product{Name: n.Name, Link: s.url("/products/" + url.PathEscape(n.Slug)), Description: plainText(n.Description),
			SeoTitle: n.Meta.Title, SeoDescription: n.Meta.Description}
		if len(n.Categories) > 0 {
			p.Category = n.Categories[0].Name
		}
		for _, i := range n.Images {
			p.Pictures = append(p.Pictures, i.URL)
		}
		if n.HasVariants {
			for _, v := range n.Variants {
				p.Variants = append(p.Variants, Variant{Name: strings.Join(v.Values, " / "), Code: v.Sku, Price: v.Price, CompareAt: v.CompareAt, Picture: v.Image.URL})
			}
		} else {
			p.Variants = []Variant{{Price: n.Price, CompareAt: n.CompareAt}}
			if len(n.Variants) > 0 {
				p.Variants[0].Code = n.Variants[0].Sku
			}
		}
		out.add(p)
	}
	if page == 1 {
		out.pages(in.Meta.Pagination.TotalPages, max(in.Meta.Pagination.PerPage, 1))
	}
	return out, nil
}

// ---- Zid: the store's own product list, then each product for its options and full text ----

type zidProduct struct {
	ID          string
	Name        string
	Sku         string
	ParentID    *string `json:"parent_id"`
	Price       float64
	SalePrice   *float64 `json:"sale_price"`
	Currency    string
	Link        string `json:"html_url"`
	Short       string `json:"short_description"`
	Description string
	Quantity    *float64
	Infinite    bool `json:"is_infinite"`
	Images      []struct {
		Image struct {
			Full string `json:"full_size"`
		}
	}
	Categories []struct{ Name string }
	Keywords   []string
	Weight     struct {
		Value *float64
		Unit  string
	}
	Seo        struct{ Title, Description string }
	Attributes []struct{ Value string }
	HasOptions bool `json:"has_options"`
	Variants   []zidProduct
}

func (z zidProduct) variant() Variant {
	var sale float64
	if z.SalePrice != nil {
		sale = *z.SalePrice
	}
	v := Variant{Code: z.Sku}
	v.Price, v.CompareAt = salePrice(z.Price, sale)
	if z.Quantity != nil && !z.Infinite {
		n := int(*z.Quantity)
		v.Stock = &n
	}
	return v
}

func readZid(ctx context.Context, s *site, task string) (batch, error) {
	page, err := pageOf(task)
	if err != nil {
		return batch{}, err
	}
	const perPage = 10
	var in struct {
		Results []zidProduct
		Pages   int `json:"pages_count"`
	}
	if _, err := s.json(ctx, "/api/v1/products?page_size="+strconv.Itoa(perPage)+"&page="+strconv.Itoa(page), &in); err != nil {
		return batch{}, err
	}
	if in.Results == nil {
		return batch{}, errNotStore
	}
	failed := make([]bool, len(in.Results))
	each(len(in.Results), func(i int) {
		var full zidProduct
		if _, err := s.json(ctx, "/api/v1/products/"+url.PathEscape(in.Results[i].ID), &full); err == nil && full.Name != "" {
			in.Results[i] = full
		} else if in.Results[i].HasOptions {
			in.Results[i].Name, failed[i] = "", true // without its options it would be wrong
		}
	})
	out := batch{missed: count(failed)}
	for _, z := range in.Results {
		if z.ParentID != nil {
			continue
		}
		p := Product{Name: z.Name, Link: z.Link, Code: z.Sku, Currency: z.Currency, Description: plainText(z.Description),
			SeoTitle: z.Seo.Title, SeoDescription: z.Seo.Description, Keywords: z.Keywords}
		if p.Description == "" {
			p.Description = plainText(z.Short)
		}
		if len(z.Categories) > 0 {
			p.Category = z.Categories[0].Name
		}
		if z.Weight.Value != nil {
			p.Weight = grams(*z.Weight.Value, z.Weight.Unit)
		}
		for _, i := range z.Images {
			p.Pictures = append(p.Pictures, i.Image.Full)
		}
		for _, c := range z.Variants {
			v := c.variant()
			var names []string
			for _, a := range c.Attributes {
				names = append(names, a.Value)
			}
			v.Name = strings.Join(names, " / ")
			if len(c.Images) > 0 {
				v.Picture = c.Images[0].Image.Full
			}
			p.Variants = append(p.Variants, v)
		}
		if len(z.Variants) == 0 {
			p.Variants = []Variant{z.variant()}
		}
		out.add(p)
	}
	if page == 1 {
		out.pages(in.Pages, perPage)
	}
	return out, nil
}

func count(marks []bool) (n int) {
	for _, m := range marks {
		if m {
			n++
		}
	}
	return n
}

// add keeps a product that can be sold.
func (b *batch) add(p Product) {
	if p.tidy() {
		b.products = append(b.products, p)
	}
}

// number reads a price written as text; 0 when it is not one. A last comma before one or two
// digits is a decimal mark ("99,50", "1.250,00"), any other comma marks thousands ("1,250.00").
func number(s string) float64 {
	s = strings.TrimSpace(s)
	if i := strings.LastIndexByte(s, ','); i >= 0 {
		if after := s[i+1:]; (len(after) == 1 || len(after) == 2) && !strings.Contains(after, ".") {
			s = strings.NewReplacer(",", "", ".", "").Replace(s[:i]) + "." + after
		}
	}
	f, err := strconv.ParseFloat(strings.ReplaceAll(s, ",", ""), 64)
	if err != nil {
		return 0
	}
	return f
}

func grams(value float64, unit string) float64 {
	switch strings.ToLower(unit) {
	case "kg", "kilograms":
		value *= 1000
	case "lb", "pounds":
		value *= 453.592
	case "oz", "ounces":
		value *= 28.3495
	}
	return math.Round(value)
}
