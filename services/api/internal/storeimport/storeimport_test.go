package storeimport

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"
)

type transport func(*http.Request) *http.Response

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r), nil }

// web is a pretend website: an answer per address (path and query). "403", "500" or "429" as a body is that status.
func web(answers map[string]string) *Handler {
	return &Handler{http: &http.Client{Transport: transport(func(r *http.Request) *http.Response {
		rec := httptest.NewRecorder()
		body, ok := answers[r.URL.RequestURI()]
		if !ok {
			body, ok = answers[r.URL.Path]
		}
		switch {
		case !ok:
			rec.WriteHeader(http.StatusNotFound)
		case body == "403":
			rec.WriteHeader(http.StatusForbidden)
		case body == "429":
			rec.WriteHeader(http.StatusTooManyRequests)
		case body == "500":
			rec.WriteHeader(http.StatusInternalServerError)
		default:
			if pages, rest, found := strings.Cut(body, "|pages|"); found {
				rec.Header().Set("X-WP-TotalPages", pages)
				body = rest
			}
			_, _ = rec.WriteString(body)
		}
		res := rec.Result()
		res.Request = r
		return res
	})}}
}

// readAllOf moves a whole pretend store, task after task, as the dashboard does.
func readAllOf(t *testing.T, h *Handler, address string) (response, []Product) {
	t.Helper()
	out, err := h.run(context.Background(), request{URL: address})
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	all, todo := out.Products, out.Todo
	for n := 0; len(todo) > 0; n++ {
		if n > 50 {
			t.Fatal("the store never ends")
		}
		next, err := h.run(context.Background(), request{URL: out.URL, Platform: out.Platform, Task: todo[0]})
		if err != nil {
			t.Fatalf("task %q: %v", todo[0], err)
		}
		all, todo = append(all, next.Products...), append(todo[1:], next.Todo...)
	}
	return out, all
}

func stockText(s *int) string {
	if s == nil {
		return "?"
	}
	return fmt.Sprint(*s)
}

// line writes a product's variants shortly: name=price<before stock.
func line(p Product) string {
	var parts []string
	for _, v := range p.Variants {
		parts = append(parts, fmt.Sprintf("%s=%g<%g x%s", v.Name, v.Price, v.CompareAt, stockText(v.Stock)))
	}
	return p.Name + ": " + strings.Join(parts, "; ")
}

func wantLines(t *testing.T, got []Product, want ...string) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("%d products, want %d: %+v", len(got), len(want), got)
	}
	for i := range want {
		if line(got[i]) != want[i] {
			t.Errorf("product %d\n got %s\nwant %s", i, line(got[i]), want[i])
		}
	}
}

func TestShopify(t *testing.T) {
	first := `{"data":{"products":{"pageInfo":{"hasNextPage":true,"endCursor":"c2"},"nodes":[
	 {"handle":"shirt","title":"Shirt","descriptionHtml":"<p>Cotton<br>Soft</p><ul><li>One</li></ul>","productType":"","seo":{"title":null,"description":null},
	  "collections":{"nodes":[{"title":"Shirts"}]},"images":{"nodes":[{"url":"https://cdn.shopify.com/1.jpg"}]},
	  "variants":{"nodes":[
	   {"sku":"S-L","availableForSale":true,"weight":0.5,"weightUnit":"KILOGRAMS","image":{"url":"https://cdn.shopify.com/l.jpg"},"price":{"amount":"450.0","currencyCode":"EGP"},"compareAtPrice":{"amount":"600.0"},"selectedOptions":[{"name":"Color","value":"Black"},{"name":"Size","value":"L"}]},
	   {"sku":null,"availableForSale":false,"weight":0.5,"weightUnit":"KILOGRAMS","image":null,"price":{"amount":"450.0","currencyCode":"EGP"},"compareAtPrice":null,"selectedOptions":[{"name":"Color","value":"Black"},{"name":"Size","value":"XL"}]}]}}]}}}`
	second := `{"data":{"products":{"pageInfo":{"hasNextPage":false,"endCursor":"c3"},"nodes":[
	 {"handle":"wallet","title":"Wallet","descriptionHtml":"","productType":"Leather","seo":{},"collections":{"nodes":[]},"images":{"nodes":[]},
	  "variants":{"nodes":[{"sku":"W","availableForSale":true,"price":{"amount":"99.50","currencyCode":"EGP"},"selectedOptions":[{"name":"Title","value":"Default Title"}]}]}}]}}}`
	h := &Handler{http: &http.Client{Transport: transport(func(r *http.Request) *http.Response {
		rec := httptest.NewRecorder()
		switch {
		case r.URL.Path == "/":
			rec.WriteHeader(http.StatusForbidden) // Shopify asks programs to prove they are people on its pages
		case r.Method == http.MethodPost && r.URL.Path == "/api/2026-10/graphql.json":
			var in struct{ Variables struct{ After *string } }
			_ = json.NewDecoder(r.Body).Decode(&in)
			if in.Variables.After == nil {
				_, _ = rec.WriteString(first)
			} else if *in.Variables.After == "c2" {
				_, _ = rec.WriteString(second)
			}
		default:
			rec.WriteHeader(http.StatusNotFound)
		}
		res := rec.Result()
		res.Request = r
		return res
	})}}
	out, all := readAllOf(t, h, "old.example")
	if out.Label != "Shopify" {
		t.Errorf("label %q", out.Label)
	}
	wantLines(t, all, "Shirt: Black / L=450<600 x?; Black / XL=450<0 x0", "Wallet: =99.5<0 x?")
	if p := all[0]; p.Description != "Cotton\nSoft\n- One" || p.Category != "Shirts" || p.Weight != 500 || p.Link != "https://old.example/products/shirt" || p.Variants[0].Picture == "" {
		t.Errorf("details %+v", p)
	}
}

func TestWooCommerce(t *testing.T) {
	prices := func(price, regular string) string {
		return `"prices":{"price":"` + price + `","regular_price":"` + regular + `","currency_code":"EGP","currency_minor_unit":2}`
	}
	list := `/wp-json/wc/store/v1/products?orderby=id&order=asc&per_page=20&page=`
	h := web(map[string]string{
		"/": `<link href="https://old.example/wp-content/x.css">`,
		list + "1": `2|pages|[{"id":7,"name":"Tea &#8211; Green","type":"simple","permalink":"https://old.example/product/tea/","sku":"T1",` + prices("21900", "25000") + `,
		  "description":"","short_description":"<p>Fresh</p>","images":[{"src":"https://old.example/t.jpg"}],"categories":[{"name":"Drinks &amp; more"}],"is_in_stock":true,"low_stock_remaining":3},
		 {"id":8,"name":"Broken","type":"variable","permalink":"https://old.example/product/broken/",` + prices("100", "100") + `,"variations":[{"id":80,"attributes":[]}],"is_in_stock":true}]`,
		list + "2": `[{"id":9,"name":"Sandwich","type":"variable","permalink":"https://old.example/product/s/",` + prices("25900", "25900") + `,"is_in_stock":true,
		  "attributes":[{"name":"Size","terms":[{"name":"12 إنش","slug":"12-%d8%a5"},{"name":"6 inch","slug":"6-inch"}]}],
		  "variations":[{"id":91,"attributes":[{"name":"Size","value":"12-%d8%a5"}]},{"id":92,"attributes":[{"name":"Size","value":"6-inch"}]}]}]`,
		"/wp-json/wc/store/v1/products?type=variation&per_page=100&parent=9": `[{"id":91,"parent":9,` + prices("39900", "39900") + `,"is_in_stock":true},{"id":92,"parent":9,` + prices("25900", "25900") + `,"is_in_stock":false}]`,
	})
	out, all := readAllOf(t, h, "https://old.example/shop?x=1")
	if out.Label != "WooCommerce" || out.Missed != 1 {
		t.Errorf("label %q, missed %d", out.Label, out.Missed)
	}
	// "Broken" is left out: its prices did not open, and a product with a wrong price is worse than none.
	wantLines(t, all, "Tea – Green: =219<250 x3", "Sandwich: 12 إنش=399<0 x?; 6 inch=259<0 x0")
	if all[0].Category != "Drinks & more" || all[0].Description != "Fresh" {
		t.Errorf("details %+v", all[0])
	}
}

func TestYouCan(t *testing.T) {
	h := web(map[string]string{
		"/": `<script>{"store":{"name":"x","currency_code":"EGP"},"cdn":"cdn.youcan.shop"}</script>`,
		"/api/products?include=variants,categories,images&page=1": `{"data":[{"name":"تمر","slug":"dates","description":"<p>طازج</p>","price":250,"compare_at_price":300,"has_variants":true,
		  "meta":{"title":"تمر عجوة","description":""},"images":[{"url":"https://cdn.youcan.shop/a.png"}],"categories":[{"name":"تمور"}],
		  "variants":[{"values":["1 كيلو"],"price":250,"compare_at_price":300,"sku":null,"image":{"url":"https://cdn.youcan.shop/b.png"}},{"values":["2 كيلو"],"price":450,"compare_at_price":null,"sku":"D2","image":{"url":null}}]},
		 {"name":"مجاني","slug":"free","price":0,"has_variants":false}],"meta":{"pagination":{"total_pages":2,"per_page":10}}}`,
		"/api/products?include=variants,categories,images&page=2": `{"data":[{"name":"شاي","slug":"tea","price":71.5,"has_variants":false,"variants":[{"values":["default"],"price":71.5,"sku":"TEA"}]}],"meta":{"pagination":{"total_pages":2,"per_page":10}}}`,
	})
	out, all := readAllOf(t, h, "http://old.example")
	if out.Currency != "EGP" || out.Label != "YouCan" {
		t.Errorf("currency %q label %q", out.Currency, out.Label)
	}
	wantLines(t, all, "تمر: 1 كيلو=250<300 x?; 2 كيلو=450<0 x?", "شاي: =71.5<0 x?")
	if all[1].Variants[0].Code != "TEA" || all[0].Category != "تمور" {
		t.Errorf("details %+v", all)
	}
}

func TestZid(t *testing.T) {
	h := web(map[string]string{
		"/": `<img src="https://media.zid.store/x.png">`,
		"/api/v1/products?page_size=10&page=1": `{"results":[{"id":"a","name":"خبز","price":116,"currency":"SAR","has_options":true},{"id":"b","name":"زيت","price":80,"sale_price":74.75,"currency":"SAR","quantity":73,"html_url":"https://old.example/products/oil"},
		  {"id":"gone","name":"بلا خياراته","price":5,"has_options":true}],"pages_count":1}`,
		"/api/v1/products/a": `{"id":"a","name":"خبز","price":116,"currency":"SAR","html_url":"https://old.example/products/bread","is_infinite":true,"weight":{"value":0.5,"unit":"kg"},"description":"<p>وصف</p>",
		  "images":[{"image":{"full_size":"https://media.zid.store/1.png"}}],"categories":[{"name":"مخبوزات"}],"has_options":true,
		  "variants":[{"id":"a1","sku":"B1","price":116,"is_infinite":true,"attributes":[{"value":"حبة"}]},{"id":"a2","sku":"B8","price":900,"sale_price":800,"quantity":4,"is_infinite":false,"attributes":[{"value":"كرتون"}]}]}`,
		"/api/v1/products/b": `{"id":"b","name":"زيت","price":80,"sale_price":74.75,"currency":"SAR","quantity":73,"html_url":"https://old.example/products/oil","short_description":"زيت بكر"}`,
	})
	_, all := readAllOf(t, h, "old.example")
	wantLines(t, all, "خبز: حبة=116<0 x?; كرتون=800<900 x4", "زيت: =74.75<80 x73")
	if all[0].Currency != "SAR" || all[0].Weight != 500 || all[1].Description != "زيت بكر" {
		t.Errorf("details %+v", all)
	}
}

func TestWuilt(t *testing.T) {
	data := `0:{"x":1} 7:{"__typename":"Product","id":"P1","title":"سيروم","handle":"serum","isInStock":true,"images":[{"src":"https://assets.wuiltstore.com/1.png"}],"variants":{"nodes":[{"title":"Default Variant","quantity":3,"trackQuantity":true,"sku":"","product":{"__typename":"Product","id":"P1","title":"سيروم"},"price":{"amount":900,"currencyCode":"EGP"},"compareAtPrice":{"amount":1100,"currencyCode":"EGP"},"image":null,"selectedOptions":[]}]},"collections":{"nodes":[{"title":"العناية"}]}}
	 8:{"__typename":"Product","id":"P2","title":"قميص","handle":"shirt","isInStock":true,"images":"$2a","variants":{"nodes":[{"title":"أحمر / L","trackQuantity":false,"price":{"amount":500,"currencyCode":"EGP"},"compareAtPrice":null,"selectedOptions":[{"option":{"name":"اللون"},"value":{"name":"أحمر"}},{"option":{"name":"المقاس"},"value":{"name":"L"}}]}]}}`
	half := len(data) / 2
	for !strings.HasPrefix(data[half:], " ") && !strings.HasPrefix(data[half:], `"`) {
		half++
	}
	push := func(s string) string {
		b, _ := json.Marshal(s)
		return `<script>self.__next_f.push([1,` + string(b) + `])</script>`
	}
	h := web(map[string]string{
		"/":                  `<script src="https://assets.wuiltstore.com/a.js"></script>`,
		"/shop?page=1":       push(data[:half]) + push(data[half:]),
		"/shop?page=2":       push("0:{}"),
		"/product/all/serum": `<meta property="og:description" content="ترطيب">`,
	})
	out, all := readAllOf(t, h, "old.example")
	if out.Label != "Wuilt" {
		t.Errorf("label %q", out.Label)
	}
	wantLines(t, all, "سيروم: =900<1100 x3", "قميص: أحمر / L=500<0 x?")
	if all[0].Description != "ترطيب" || all[0].Category != "العناية" {
		t.Errorf("details %+v", all[0])
	}
}

func TestPagesOfOtherStores(t *testing.T) {
	var packed bytes.Buffer
	z := gzip.NewWriter(&packed)
	_, _ = z.Write([]byte(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
	 <url><loc>http://www.old.example/products/easy</loc><image:image><image:loc>https://old.example/products/not-a-page.jpg</image:loc></image:image></url>
	 <url><loc>https://old.example/en/item-1/p11</loc></url><url><loc>https://old.example/ar/item-1/p11</loc></url>
	 <url><loc>https://other.example/products/foreign</loc></url></urlset>`))
	_ = z.Close()
	h := web(map[string]string{
		"/":           `<img src="https://cdn.easy-orders.net/x">`,
		"/robots.txt": "User-agent: *\nSitemap: https://old.example/maps.xml",
		"/maps.xml": `<sitemapindex><sitemap><loc>https://old.example/product_cat.xml</loc></sitemap><sitemap><loc>https://old.example/products.xml.gz</loc></sitemap>
		  <sitemap><loc>https://old.example/maps.xml</loc></sitemap></sitemapindex>`,
		"/products.xml.gz": packed.String(),
		"/product_cat.xml": `<urlset><url><loc>https://old.example/products/wrong</loc></url></urlset>`,
	})
	out, err := h.run(context.Background(), request{URL: "old.example"})
	if err != nil {
		t.Fatal(err)
	}
	if out.Label != "Easy Orders" || len(out.Todo) != 1 || out.Todo[0] != "https://old.example/products/easy\nhttps://old.example/ar/item-1/p11" {
		t.Errorf("label %q todo %q", out.Label, out.Todo)
	}
}

const easyList = "/api/v1/products?limit=50&sort=created_at,asc&join=categories,variations.props,variants.variationProps&page="

// The whole store comes from Easy Orders' own list; one page is opened, for the currency.
func TestEasyOrdersList(t *testing.T) {
	h := web(map[string]string{
		"/": `<img src="https://cdn.easy-orders.net/x">`,
		easyList + "1": `{"data":[{"name":"secret","slug":"secret","price":1,"hidden":true},{"name":"كيبورد","slug":"a","price":1400,"sale_price":850,"categories":[{"name":"كمبيوتر"}],"track_stock":true,"disable_orders_for_no_stock":true,
			"variations":[{"name":"اللون","props":[{"name":"أسود","value":"https://x.example/b.jpg"}]}],
			"variants":[{"price":1400,"sale_price":850,"quantity":3,"taager_code":"K-1","variation_props":[{"variation":"اللون","variation_prop":"أسود"}]},{"price":1500,"quantity":0,"variation_props":[{"variation":"اللون","variation_prop":"أبيض"}]}]},{"name":"طبق","slug":"b","price":20}],"totalPages":3}`,
		easyList + "2": `{"data":[{"name":"كوب","slug":"كوب","price":60,"variants":null,"categories":null}],"totalPages":3}`,
		easyList + "3": "429",
		// The first page opened for the currency is refused, the next one writes it carelessly.
		"/products/a": "500",
		"/products/b": `<meta property="product:price:currency" content="sar ">`,
	})
	out, err := h.run(context.Background(), request{URL: "old.example"})
	if err != nil || out.Platform != "easyorders" || out.Label != "Easy Orders" || !slices.Equal(out.Todo, []string{"2 SAR", "3 SAR"}) {
		t.Fatalf("read as %q %q, then %q, %v", out.Platform, out.Label, out.Todo, err)
	}
	next, err := h.run(context.Background(), request{URL: out.URL, Platform: out.Platform, Task: "2 SAR"})
	if err != nil {
		t.Fatal(err)
	}
	all := append(out.Products, next.Products...)
	// Asked to slow down half way: said as it is, so the dashboard asks nothing more.
	if _, err := h.run(context.Background(), request{URL: out.URL, Platform: out.Platform, Task: "3 SAR"}); !errors.Is(err, errLimited) {
		t.Errorf("a limited page: %v", err)
	}
	wantLines(t, all, "كيبورد: أسود=850<1400 x3; أبيض=1500<0 x0", "طبق: =20<0 x?", "كوب: =60<0 x?")
	if p := all[0]; p.Category != "كمبيوتر" || p.Currency != "SAR" || all[2].Currency != "SAR" || p.Variants[0].Code != "K-1" || p.Variants[0].Picture == "" || p.Link != "https://old.example/products/a" {
		t.Errorf("details %+v", p)
	}
	for _, task := range []string{"0", "x", "2 sar", "2\nhttps://old.example/", "99999"} {
		if _, err := h.run(context.Background(), request{URL: "old.example", Platform: "easyorders", Task: task}); !errors.Is(err, errAddress) {
			t.Errorf("task %q: %v", task, err)
		}
	}
}

// The platform's list fails: the store's own sitemap is read, and without one the merchant is told
// to try again, not that the store is empty.
func TestEasyOrdersListFails(t *testing.T) {
	for _, answer := range []string{"429", "500"} {
		site := map[string]string{"/": `<img src="https://cdn.easy-orders.net/x">`, easyList + "1": answer}
		if _, err := web(site).run(context.Background(), request{URL: "old.example"}); !errors.Is(err, errFailing) {
			t.Errorf("list answers %s: %v", answer, err)
		}
		site["/sitemap.xml"] = "<urlset><url><loc>https://old.example/products/a</loc></url></urlset>"
		if out, err := web(site).run(context.Background(), request{URL: "old.example"}); err != nil || out.Platform != "pages" || len(out.Todo) != 1 {
			t.Errorf("list answers %s, with a sitemap: %+v %v", answer, out, err)
		}
	}
}

func TestProductPages(t *testing.T) {
	at, _ := url.Parse("https://old.example/products/x")
	cases := map[string]struct{ page, want string }{
		"easy orders": {`<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"product":{"name":"كيبورد","price":1400,"sale_price":850,"sku":"R8","track_stock":true,"disable_orders_for_no_stock":true,"quantity":0,
		  "images":["https://files.easy-orders.net/1.jpg"],"variations":[{"name":"color","props":[{"name":"grey","value":"https://x.example/g.jpg"}]}],
		  "variants":[{"price":1400,"sale_price":850,"quantity":2,"variation_props":[{"variation":"color","variation_prop":"grey"}]},{"price":1400,"sale_price":0,"quantity":0,"variation_props":[{"variation":"color","variation_prop":"BLACK"}]}]}}}}</script>`,
			"كيبورد: grey=850<1400 x2; BLACK=1400<0 x0"},
		"easy orders that sells at zero": {`<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"product":{"name":"كوب","price":60,"track_stock":true,"quantity":0}}}}</script>`, "كوب: =60<0 x?"},
		"search data with a line break inside": {"<script type=\"application/ld+json\">[{\"@type\":\"Product\",\"name\":\"كريم\",\"description\":\"سطر\nآخر\",\"offers\":{\"@type\":\"Offer\",\"price\":\"56.64\",\"priceCurrency\":\"SAR\",\"availability\":\"https://schema.org/OutOfStock\"}}]</script>",
			"كريم: =56.64<0 x0"},
		"search data in a graph with many offers": {`<script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":["Product"],"name":"A &amp; B","offers":{"@type":"AggregateOffer","lowPrice":"1,250.00","priceCurrency":"EGP"}}]}</script>`, "A & B: =1250<0 x?"},
		"search data with its choices": {`<script type="application/ld+json">{"@type":"ProductGroup","name":"Shoe","hasVariant":[{"@type":"Product","name":"Shoe - 41","size":"41","sku":"S41","offers":{"price":900,"priceCurrency":"EGP"}},{"@type":"Product","name":"Shoe - 42","offers":{"price":950,"availability":"SoldOut"}}]}</script>`,
			"Shoe: 41=900<0 x?; 42=950<0 x0"},
		"a list of other products is not this page's": {`<script type="application/ld+json">{"@type":"ItemList","itemListElement":[{"item":{"@type":"Product","name":"Other","offers":{"price":5}}}]}</script>`, ": "},
		"odoo": {`<div itemprop="offers"><span itemprop="price">510.00</span><span itemprop="listPrice">600.0</span><span itemprop="priceCurrency">EGP</span></div><h1 itemprop="name">Jeans</h1>
		  <ul><li><label><input type="radio" checked data-attribute_name="مقاس" data-value_name="30"></label></li><li><label><input type="radio" data-attribute_name="مقاس" data-value_name="32"><span class="variant_price_extra">+ <span class="oe_currency_value">40.00</span></span></label></li></ul>
		  <ul><li><input type="radio" data-attribute_name="خامة" data-value_name="قطن"></li></ul>`, "Jeans: 30=510<600 x?; 32=550<640 x?"},
		"a product under the path of its page": {`<ol itemscope itemtype="https://schema.org/BreadcrumbList"><li itemprop="itemListElement" itemscope><b itemprop="name">Home</b></li></ol>
		  <div itemscope itemtype="http://schema.org/Product"><div itemprop="brand" itemscope><b itemprop="name">Brand</b></div><h1 itemprop="name">Lamp</h1><div itemprop="offers" itemscope><b itemprop="price" content="1.250,50"></b></div></div>`, "Lamp: =1250.5<0 x?"},
		"share tags":               {`<meta property="og:title" content="Lamp"><meta property="product:price:amount" content="300"><meta property="product:sale_price:amount" content="250"><meta property="product:price:currency" content="EGP"><meta property="product:availability" content="in stock">`, "Lamp: =250<300 x?"},
		"a page without a product": {`<h1 itemprop="name">About us</h1>`, ": "},
	}
	for name, c := range cases {
		p := productOf(readPage([]byte(c.page)), at)
		p.tidy()
		if line(p) != c.want {
			t.Errorf("%s\n got %s\nwant %s", name, line(p), c.want)
		}
	}
}

func TestRefusals(t *testing.T) {
	cases := map[string]struct {
		h    *Handler
		in   request
		want error
	}{
		"not an address":             {web(nil), request{URL: "just words"}, errAddress},
		"with a password":            {web(nil), request{URL: "https://a:b@old.example"}, errAddress},
		"another port":               {web(nil), request{URL: "https://old.example:5432"}, errAddress},
		"another kind of address":    {web(nil), request{URL: "file:///etc/passwd"}, errAddress},
		"a name inside the server":   {web(nil), request{URL: "http://localhost"}, errAddress},
		"unknown platform":           {web(nil), request{URL: "old.example", Platform: "x", Task: "1"}, errAddress},
		"a page of another website":  {web(nil), request{URL: "old.example", Platform: "pages", Task: "https://other.example/products/1"}, errAddress},
		"too many pages at once":     {web(nil), request{URL: "old.example", Platform: "pages", Task: strings.Repeat("https://old.example/products/1\n", 9)}, errAddress},
		"a page number out of range": {web(nil), request{URL: "old.example", Platform: "youcan", Task: "-1"}, errAddress},
		"refuses programs":           {web(map[string]string{"/": "403"}), request{URL: "old.example"}, errBlocked},
		"fails now":                  {web(map[string]string{"/": "500"}), request{URL: "old.example"}, errFailing},
		"no products at all":         {web(map[string]string{"/": "<h1>Blog</h1>"}), request{URL: "old.example"}, errNotStore},
	}
	for name, c := range cases {
		if _, err := c.h.run(context.Background(), c.in); !errors.Is(err, c.want) {
			t.Errorf("%s: %v, want %v", name, err, c.want)
		}
	}
}

// Pages made to keep the server busy: each must end at once, not after minutes.
func TestPagesMadeToWasteTime(t *testing.T) {
	nested, _ := json.Marshal(strings.Repeat(wuiltProductMark+":", 60_000))
	pages := map[string]string{
		"products inside products": `<script>self.__next_f.push([1,` + string(nested) + `])</script>`,
		"endless choices":          strings.Repeat(`<input data-attribute_name="a" data-value_name="b">`, 40_000),
		"numbered choices":         "",
		"deep data":                `<script type="application/ld+json">` + strings.Repeat(`{"offers":[`, 100_000) + `</script>`,
		"deep page":                strings.Repeat(`<div itemprop="x">`, 100_000),
	}
	var b strings.Builder
	for i := range 40_000 {
		fmt.Fprintf(&b, `<input data-attribute_name="a" data-value_name="%d">`, i)
	}
	pages["numbered choices"] = b.String()
	for name, body := range pages {
		start := time.Now()
		p := productOf(readPage([]byte(body)), nil)
		p.tidy()
		wuiltProducts([]byte(body))
		if took := time.Since(start); took > 10*time.Second {
			t.Errorf("%s took %s", name, took)
		}
	}
}

// The real client never reaches the server's own network, whatever the address says.
func TestNeverInside(t *testing.T) {
	h := &Handler{http: client}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	for _, inside := range []string{"http://127.0.0.1", "http://169.254.169.254", "http://10.0.0.1", "http://100.64.0.1", "http://localtest.me"} {
		if out, err := h.run(ctx, request{URL: inside}); err == nil {
			t.Errorf("%s was read: %+v", inside, out)
		}
	}
}

func TestTidy(t *testing.T) {
	bad := Product{Name: " a\n b ", Variants: []Variant{{Name: "L", Price: 5}, {Name: "L", Price: 6}, {Name: "M", Price: 0}, {Name: "S", Price: -4}}, Pictures: []string{"x", "x", ""}}
	if !bad.tidy() || line(bad) != "a b: L=5<0 x?; L 2=6<0 x?" || len(bad.Pictures) != 1 {
		t.Errorf("tidy: %s %v", line(bad), bad.Pictures)
	}
}

func TestRealStoreSurprises(t *testing.T) {
	// A list of a big store: far over a page's size, cut at the end, with no closing tags.
	var list strings.Builder
	list.WriteString("<urlset>")
	for i := range 45_000 {
		fmt.Fprintf(&list, "<url><loc><![CDATA[https://old.example/ar/%s/p%d]]></loc><changefreq>daily</changefreq></url>", strings.Repeat("x", 300), i%200)
	}
	h := web(map[string]string{"/": "x", "/sitemap.xml": list.String() + "<url><loc>https://old"})
	out, err := h.run(context.Background(), request{URL: "old.example"})
	if err != nil || len(out.Todo) != 200/perLinks || out.Missed == 0 {
		t.Errorf("a big list: %d tasks, missed %d, %v", len(out.Todo), out.Missed, err)
	}

	links, _ := productLinks([]string{"https://old.example/en/brand/3-x", "https://old.example/en/mouse/3907-a-b.html", "https://old.example/ar/mouse/3907-a-b.html", "https://old.example/en/12-mice"})
	if len(links) != 1 || links[0] != "https://old.example/ar/mouse/3907-a-b.html" {
		t.Errorf("PrestaShop links %q", links)
	}
	links, _ = productLinks([]string{"https://old.example/12-piece-dinner-set.html", "https://old.example/blue-mug.html", "https://old.example/steel-pan.html"})
	if len(links) != 3 {
		t.Errorf("a name that starts with a number hid the others: %q", links)
	}
	h = web(map[string]string{"/": "x", "/sitemap.xml": `<ns0:sitemapindex><ns0:sitemap><ns0:loc>https://old.example/m.xml</ns0:loc></ns0:sitemap></ns0:sitemapindex>`,
		"/m.xml": `<ns0:url><ns0:loc>https://old.example/i.php?product_id=5&amp;x=1</ns0:loc><image:loc>https://old.example/products/a.jpg</image:loc></ns0:url><loc><![CDATA[https://old.example/i.php?product_id=6&currency=EGP]]></loc>`})
	if out, err := h.run(context.Background(), request{URL: "old.example"}); err != nil || !slices.Equal(out.Todo, []string{"https://old.example/i.php?product_id=5&x=1\nhttps://old.example/i.php?product_id=6&currency=EGP"}) {
		t.Errorf("prefixed list: %q %v", out.Todo, err)
	}
	if got := oneLine("خضار\u200b  \u2068وفاكهة\u2069 "); got != "خضار وفاكهة" {
		t.Errorf("unseen marks stay: %q", got)
	}

	// A website that asks to slow down is asked nothing more, and one that names itself in its header is asked first.
	asked := 0
	count := func(answer func(r *http.Request, rec *httptest.ResponseRecorder)) *Handler {
		asked = 0
		return &Handler{http: &http.Client{Transport: transport(func(r *http.Request) *http.Response {
			asked++
			rec := httptest.NewRecorder()
			answer(r, rec)
			res := rec.Result()
			res.Request = r
			return res
		})}}
	}
	h = count(func(_ *http.Request, rec *httptest.ResponseRecorder) { rec.WriteHeader(http.StatusTooManyRequests) })
	if _, err := h.run(context.Background(), request{URL: "old.example"}); !errors.Is(err, errBlocked) || asked != 1 {
		t.Errorf("slow down: %v after %d requests", err, asked)
	}
	h = count(func(r *http.Request, rec *httptest.ResponseRecorder) {
		rec.Header().Set("X-Powered-By", "Youcan.Private.DC/2.0")
		if r.URL.Path == "/api/products" {
			_, _ = rec.WriteString(`{"data":[{"name":"a","slug":"a","price":5}],"meta":{"pagination":{"total_pages":1,"per_page":10}}}`)
		}
	})
	if out, err := h.run(context.Background(), request{URL: "old.example"}); err != nil || out.Label != "YouCan" || asked != 2 {
		t.Errorf("YouCan: %+v %v after %d requests", out, err, asked)
	}

	// The address with "www." is broken, the one without it opens.
	h = &Handler{http: &http.Client{Transport: &onlyBare{web(map[string]string{"/": "x", "/sitemap.xml": "<urlset><url><loc>https://old.example/products/a</loc></url></urlset>"}).http.Transport}}}
	if out, err := h.run(context.Background(), request{URL: "www.old.example"}); err != nil || out.URL != "https://old.example" || len(out.Todo) != 1 {
		t.Errorf("without www: %+v %v", out, err)
	}
}

type onlyBare struct{ http.RoundTripper }

func (o *onlyBare) RoundTrip(r *http.Request) (*http.Response, error) {
	if strings.HasPrefix(r.URL.Host, "www.") {
		return nil, errors.New("its certificate is for another name")
	}
	return o.RoundTripper.RoundTrip(r)
}

func TestNumber(t *testing.T) {
	for in, want := range map[string]float64{"99,50": 99.5, "99,5": 99.5, "1,250": 1250, "1,250.00": 1250, "1.250,00": 1250, "12,345,678": 12345678, "99.50": 99.5, "": 0, "x": 0, ",": 0} {
		if got := number(in); got != want {
			t.Errorf("number(%q) = %v, want %v", in, got, want)
		}
	}
}

// What is not whole is said: a product with too many options, a page or a list that fails now.
func TestNothingIsLostSilently(t *testing.T) {
	big := Product{Name: "a"}
	for i := range maxVariants + 1 {
		big.Variants = append(big.Variants, Variant{Name: fmt.Sprint(i), Price: 1})
	}
	if !big.tidy() || !big.Cut {
		t.Error("a product with too many options is not marked")
	}
	var choices strings.Builder
	for i := range 220 {
		fmt.Fprintf(&choices, `<input data-attribute_name="%d" data-value_name="%d">`, i%2, i)
	}
	if p := productOf(readPage([]byte(`<b itemprop="name">a</b><b itemprop="price">5</b>`+choices.String())), nil); !p.Cut {
		t.Error("combinations left out are not marked")
	}
	h := web(map[string]string{
		"/products/a": "500", "/products/b": `<meta property="og:title" content="B"><meta property="product:price:amount" content="5">`,
		"/": "x", "/sitemap.xml": `<sitemapindex><sitemap><loc>https://old.example/products-1.xml</loc></sitemap><sitemap><loc>https://old.example/products-2.xml</loc></sitemap></sitemapindex>`,
		"/products-1.xml": "500", "/products-2.xml": `<urlset><url><loc>https://old.example/products/b</loc></url></urlset>`,
	})
	out, err := h.run(context.Background(), request{URL: "old.example", Platform: "pages", Task: "https://old.example/products/a\nhttps://old.example/products/b\nhttps://old.example/products/removed"})
	if err != nil || len(out.Products) != 1 || out.Missed != 1 {
		t.Errorf("pages: %+v %v", out, err)
	}
	if out, err = h.run(context.Background(), request{URL: "old.example"}); err != nil || out.Missed != 1 || len(out.Todo) != 1 {
		t.Errorf("lists: %+v %v", out, err)
	}
	var many []string
	for i := range maxProducts + 1 {
		many = append(many, fmt.Sprintf("https://old.example/products/%d", i))
	}
	if links, cut := productLinks(many); len(links) != maxProducts || !cut {
		t.Errorf("a longer store: %d links, cut %v", len(links), cut)
	}
}

func FuzzProductPage(f *testing.F) {
	f.Add(`<script type="application/ld+json">{"@type":"Product","name":"a","offers":[{"offers":[1,null]}]}</script>`)
	f.Add(`<script id="__NEXT_DATA__">{"props":{"pageProps":{"product":{}}}}</script>`)
	f.Fuzz(func(t *testing.T, page string) {
		p := productOf(readPage([]byte(page)), nil)
		p.tidy()
		wuiltProducts([]byte(page))
	})
}
