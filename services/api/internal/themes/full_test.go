package themes

import (
	"strings"
	"testing"
)

func fullDesign() Design {
	return Design{Sections: map[string]string{
		"layout":   `<div class="shell">{{ content_for_header }}<main>{{ content_for_page }}</main>{{ content_for_footer }}</div>`,
		"header":   `<header>{{ store.name }}</header>`,
		"footer":   `<footer>{{ page_name }}</footer>`,
		"home":     `<h1>home</h1>`,
		"product":  `<button data-koko-add-to-cart="1">buy</button>`,
		"category": `<h1>cat</h1>`,
		"cart":     `<div data-koko-cart></div>`,
		"checkout": `<div data-koko-checkout></div>`,
		"track":    `<div data-koko-track></div>`,
	}, ThemeData: map[string]any{}}
}

func TestFullProblems(t *testing.T) {
	if f := fullDesign().FullProblems(); len(f) != 0 {
		t.Fatalf("complete theme has problems: %v", f)
	}
	if f := (Design{Sections: map[string]string{"home": "x"}}).FullProblems(); len(f) != 0 {
		t.Fatalf("not a full theme, got %v", f)
	}
	d := fullDesign()
	d.Sections["checkout"] = "<p>no form</p>"
	delete(d.Sections, "track")
	d.Sections["layout"] = "<main></main>"
	f := d.FullProblems()
	for _, k := range []string{"sections.checkout", "sections.track", "sections.layout"} {
		if f[k] == "" {
			t.Errorf("missing problem %s in %v", k, f)
		}
	}
}

func TestRenderPage(t *testing.T) {
	b := map[string]any{"store": map[string]any{"name": "Shop"}}
	html, err := RenderPage(fullDesign(), "home", b)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"<header>Shop</header>", "<main><h1>home</h1></main>", "<footer>home</footer>"} {
		if !strings.Contains(html, want) {
			t.Errorf("want %q in %s", want, html)
		}
	}
	// A page the theme lacks falls to not_found, else an empty body.
	if html, err = RenderPage(fullDesign(), "search", b); err != nil || !strings.Contains(html, "<main></main>") {
		t.Errorf("missing page: %q %v", html, err)
	}
	d := fullDesign()
	d.Sections["home"] = `{{ 1 | nosuchfilter }}`
	if _, err := RenderPage(d, "home", b); err == nil {
		t.Error("a failing page must return an error")
	}
}
