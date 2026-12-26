package themes

import (
	"strings"
	"testing"
)

// Each mistake an AI theme can render with is named; what is right is left alone.
func TestAdviseNamesEachMistake(t *testing.T) {
	d := Design{Sections: map[string]string{
		"layout":   "{{ content_for_page }}",
		"home":     `<form></form>`,
		"category": `{% for p in products %}{% endfor %}`,
		"search":   `{{ pagination.next_url }}`,
	}, Style: `:root{--coco-text:#fff;--coco-surface:#fafafa}.a{width:900px}.b{max-width:900px}@media (min-width:768px){.c{width:700px}}`}
	home := `<h1>x</h1><h1>y</h1><img alt=""><img src="/a.jpg"><a href="#">x</a><a href="#gone">x</a><a href="#here">x</a><p id="here"></p>
		<a href="https://s.shop/about">x</a><a href="https://s.shop/faq">x</a><a href="products">x</a><a href="/product/1">x</a><a href="https://wa.me/2010">x</a><a href="tel:010">x</a><a href="https://s.shop/products?page=2">x</a>`
	out := strings.Join(Advise(d, map[string]string{"home": home}, "https://s.shop", []string{"faq"}), "\n")
	for _, want := range []string{"<form>", "category: لا توجد روابط صفحات", "بلا عنوان", "بلا وصف", "فارغ أو #", "#gone", "/about", "الرابط products ", "2 من عناوين h1", "900px", "--coco-radius", "--coco-text فوق --coco-surface "} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in:\n%s", want, out)
		}
	}
	for _, not := range []string{"search:", "#here", "/faq", "/product/1", "wa.me", "tel:", "page=2", "700px", "layout:"} {
		if strings.Contains(out, not) {
			t.Errorf("wrong advice about %q in:\n%s", not, out)
		}
	}
}

func TestContrast(t *testing.T) {
	if c, ok := contrast("#000", "#ffffff"); !ok || c < 20.9 || c > 21.1 {
		t.Fatalf("black on white: %v %v", c, ok)
	}
	if _, ok := contrast("var(--x)", "#fff"); ok {
		t.Fatal("a variable was measured")
	}
}
