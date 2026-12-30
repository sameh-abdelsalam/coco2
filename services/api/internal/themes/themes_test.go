package themes

import (
	"strings"
	"testing"
)

func samplePage() Page {
	return Page{
		Store: Store{Name: "متجر النور", Slug: "noor", URL: "https://cocoorders.com/store/noor", WhatsApp: "+20 10 1234 5678"},
		Products: []Product{
			{ID: "p1", Name: `قميص <b>كتان</b>`, Category: "رجالي", Image: "https://cdn/x.jpg", HasVariants: true,
				Variants: []Variant{{ID: "v1", Name: "M", Price: 450, CompareAt: 600, Availability: "in_stock"}, {ID: "v2", Name: "L", Price: 300, Availability: "sold_out"}}},
			{ID: "p2", Name: "ساعة", Category: "اكسسوارات", Variants: []Variant{{ID: "v3", Name: "أساسي", Price: 1450, Availability: "low_stock"}}},
		},
		Categories: []Category{{ID: "c1", Slug: "men", Name: "رجالي", Products: 1}},
		Slides:     []Slide{{Image: "https://cdn/s1.jpg", Alt: "عرض"}},
		ThemeData:  map[string]any{"title": "<i>جديد</i>"},
	}
}

// The contract's identifiers and aliases reach templates, every store text arrives escaped, money
// is formatted, a sold out choice's lower price is never the product's price, and exact stock never
// leaves (only the display estimate).
func TestBindingsAndRender(t *testing.T) {
	b := Bindings(samplePage())
	tpl := `{% for product in products %}[{{ product.name }}|{{ product.title }}|{{ product.sale_price | money }}|{{ product.price | money }}|{{ product.discount_percent }}|{{ product.quantity }}|{{ product.variations.size }}]{% endfor %}{{ theme_data.title }}{{ categories.first.products_count }}{{ slides.first.alt }}{{ shop.name }}`
	out, err := Render(tpl, b, nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"[قميص &lt;b&gt;كتان&lt;/b&gt;|", "|450 ج.م|600 ج.م|25|99|1]", "[ساعة|ساعة|1,450 ج.م|1,450 ج.م|0|3|0]", "&lt;i&gt;جديد&lt;/i&gt;", "1عرضمتجر النور"} {
		if !strings.Contains(out, want) {
			t.Fatalf("missing %q in %s", want, out)
		}
	}
	section := map[string]any{"title": "الأكثر مبيعًا", "limit": 1}
	if out, err := Render(`{{ section.title }}{% for p in products limit: section.limit %}{{ p.id }}{% endfor %}`, b, section); err != nil || out != "الأكثر مبيعًا"+"p1" {
		t.Fatalf("section settings: %q %v", out, err)
	}
}

func TestCheck(t *testing.T) {
	bad := map[string]string{
		"script":  `<div><script>alert(1)</script></div>`,
		"onclick": `<button onclick="steal()">x</button>`,
		"js url":  `<a href="javascript:alert(1)">x</a>`,
		"syntax":  `{% for p in products %}{{ p.name }}`,
		"iframe":  `<iframe src="x"></iframe>`,
	}
	for name, src := range bad {
		if err := Check(src, Untrusted); err == nil {
			t.Fatalf("%s accepted", name)
		}
	}
	if err := Check(`<button onclick="x()">x</button>`, Trusted); err != nil {
		t.Fatalf("trusted theme refused: %v", err)
	}
	if err := Check(`<a data-coco-add-to-cart="{{ product.id }}">{{ product.name }}</a>`, Untrusted); err != nil {
		t.Fatalf("safe template refused: %v", err)
	}
}
