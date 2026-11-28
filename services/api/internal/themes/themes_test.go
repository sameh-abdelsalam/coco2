package themes

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func samplePage() Page {
	return Page{
		Store: Store{Name: "متجر النور", Slug: "noor", URL: "https://kokoorders.online/store/noor"},
		Products: []Product{
			{ID: "p1", Name: `قميص <b>كتان</b>`, Category: "رجالي", Image: "https://cdn/x.jpg", HasVariants: true,
				Variants: []Variant{{ID: "v1", Name: "M", Price: 450, CompareAt: 600, Availability: "in_stock"}, {ID: "v2", Name: "L", Price: 450, Availability: "sold_out"}}},
			{ID: "p2", Name: "ساعة", Category: "اكسسوارات", Variants: []Variant{{ID: "v3", Name: "أساسي", Price: 1450, Availability: "low_stock"}}},
		},
		Categories: []Category{{ID: "c1", Slug: "men", Name: "رجالي", Products: 1}},
		Slides:     []Slide{{Image: "https://cdn/s1.jpg", Alt: "عرض"}},
		ThemeData:  map[string]any{"title": "<i>جديد</i>"},
	}
}

// The contract's identifiers and aliases reach templates, every store text arrives escaped, money
// is formatted, and exact stock never leaves (only the display estimate).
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
	if err := Check(`<a data-koko-add-to-cart="{{ product.id }}">{{ product.name }}</a>`, Untrusted); err != nil {
		t.Fatalf("safe template refused: %v", err)
	}
}

// Every home template of the bought themes parses and renders with koko's data (the layer works
// for all 144 themes). Skipped when the bundle is not next to the code.
func TestBundleThemesRender(t *testing.T) {
	dir := filepath.Join("..", "..", "..", "..", "themes-bundle", "themes")
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Skip("themes-bundle not found")
	}
	b := Bindings(samplePage())
	rendered := 0
	for _, e := range entries {
		raw, err := os.ReadFile(filepath.Join(dir, e.Name(), "next-data.json"))
		if err != nil {
			continue
		}
		var d struct {
			Props struct {
				PageProps struct {
					HomeSections map[string]any `json:"homeSections"`
				} `json:"pageProps"`
			} `json:"props"`
		}
		if err := json.Unmarshal(raw, &d); err != nil {
			t.Fatalf("%s: %v", e.Name(), err)
		}
		for _, key := range SectionOrder {
			src, _ := d.Props.PageProps.HomeSections[key].(string)
			if src == "" {
				continue
			}
			if err := Check(src, Trusted); err != nil {
				t.Fatalf("%s %s: %v", e.Name(), key, err)
			}
			if _, err := Render(src, b, map[string]any{"title": "قسم"}); err != nil {
				t.Fatalf("%s %s: %v", e.Name(), key, err)
			}
			rendered++
		}
	}
	if rendered < 700 {
		t.Fatalf("rendered only %d templates", rendered)
	}
}
