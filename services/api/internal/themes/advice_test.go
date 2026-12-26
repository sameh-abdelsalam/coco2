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
		<a href="https://s.shop/about">x</a><a href="https://s.shop/faq">x</a><a href="https://s.shop/terms">x</a><a href="products">x</a><a href="#" data-coco-buy-now="1">buy</a><a id="spot"></a><a href="#%D8%B9%D8%B1%D9%88%D8%B6">x</a><p id="عروض"></p><a href="/product/1">x</a><a href="https://wa.me/2010">x</a><a href="tel:010">x</a><a href="https://s.shop/products?page=2">x</a>`
	out := strings.Join(Advise(d, map[string]string{"home": home}, "https://s.shop", map[string]bool{"faq": true, "terms": false}), "\n")
	for _, want := range []string{"<form>", "category: لا توجد روابط صفحات", "بلا عنوان", "بلا وصف", "فارغ أو #", "#gone", "/about", "/terms لصفحة غير منشورة", "الرابط products ", "2 من عناوين h1", "900px", "--coco-radius", "--coco-text فوق --coco-surface "} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in:\n%s", want, out)
		}
	}
	for _, not := range []string{"search:", "#here", "/faq", "/product/1", "wa.me", "tel:", "page=2", "700px", "layout:", "عروض", "D8"} {
		if strings.Contains(out, not) {
			t.Errorf("wrong advice about %q in:\n%s", not, out)
		}
	}
	// A later rule fixes an unreadable color, as it does in the browser.
	d.Style += `:root{--coco-text:#111;--coco-surface-2:#fff;--coco-muted:#555;--coco-accent:#0b7a44;--coco-accent-ink:#fff;--coco-danger:#b91c1c;--coco-warn:#92400e}`
	if out := strings.Join(Advise(d, nil, "https://s.shop", nil), "\n"); strings.Contains(out, "صعب القراءة") {
		t.Errorf("a fixed color is still reported:\n%s", out)
	}
	if n := strings.Count(out, "فارغ أو #"); n != 1 {
		t.Errorf("dead link lines: %d", n)
	}
}

// A mistake in the footer is one line naming the pages, not a line for each.
func TestAdviseGroupsPages(t *testing.T) {
	out := Advise(Design{}, map[string]string{"cart": `<a href="/gone">x</a><a href="/gone">y</a>`, "track": `<a href="/gone">x</a>`}, "https://s.shop", nil)
	if n := strings.Count(strings.Join(out, "\n"), "/gone"); n != 1 || !strings.HasPrefix(out[0], "cart, track: ") {
		t.Fatalf("%d lines: %v", n, out)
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
