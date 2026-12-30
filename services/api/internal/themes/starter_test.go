package themes

import (
	"strings"
	"testing"
)

// The starter theme the AI tools begin from passes every check an AI's own theme must pass and
// renders every store page with store data, its platform blocks kept by the cleaner.
func TestStarterThemeWorks(t *testing.T) {
	if f := Starter.Validate(Untrusted); len(f) > 0 {
		t.Fatalf("starter refused: %v", f)
	}
	if f := Starter.FullProblems(); len(f) > 0 {
		t.Fatalf("starter misses parts: %v", f)
	}
	sample := samplePage()
	sample.Products[0].Image, sample.Slides[0].Image = "/x.jpg", "/s1.jpg" // outside pictures are dropped by the cleaner
	b := Bindings(sample)
	b["payments"] = []any{map[string]any{"name": "الدفع عند الاستلام", "pay_on_delivery": true}}
	b["shipping"] = map[string]any{"free_from": 1000}
	b["offers"] = []any{map[string]any{"code": "EID10", "label": "خصم 10%", "type": "percent", "value": 10.0, "min_subtotal": 500.0, "ends_at": ""}}
	products := b["products"].([]any)
	categories := b["categories"].([]any)
	want := map[string]string{"home": "EID10", "product": "data-coco-order-form", "cart": "data-coco-cart",
		"checkout": "data-coco-checkout", "track": "data-coco-track", "category": "card", "search": "data-coco-search", "products": "card"}
	pages := map[string]string{}
	for _, page := range StorePages {
		pb := map[string]any{}
		for k, v := range b {
			pb[k] = v
		}
		pb["product"], pb["category"], pb["results"], pb["search_query"], pb["related"] = products[0], categories[0], products, "قميص", products[1:]
		pb["pagination"] = Pagination("https://cocoorders.com/store/noor/products", "", "", 2, 24, 60)
		html, err := RenderPage(Starter, page, pb)
		if err != nil {
			t.Fatalf("%s: %v", page, err)
		}
		pages[page] = html
		if w := want[page]; w != "" && !strings.Contains(html, w) {
			t.Errorf("%s: %q missing after cleaning", page, w)
		}
	}
	if !strings.Contains(pages["home"], `alt="قميص &lt;b&gt;`) {
		t.Error("a product name with signs lost its picture text")
	}
	if !strings.Contains(pages["home"], `https://wa.me/201012345678`) {
		t.Error("the store's WhatsApp link has no country code")
	}
	for _, a := range Advise(Starter, pages, "https://cocoorders.com/store/noor", nil) {
		t.Error(a)
	}
}
