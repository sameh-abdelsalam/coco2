package oldlinks

import "testing"

func TestKey(t *testing.T) {
	same := map[string]string{
		"https://www.hala.com/products/Leather-Watch/?utm_source=fb": "/products/leather-watch",
		"hala.com/products/leather-watch":                            "/products/leather-watch",
		"products/leather-watch":                                     "/products/leather-watch",
		"/products/leather-watch?variant=12#reviews":                 "/products/leather-watch",
		"https://hala.com/product/%D8%B3%D8%A7%D8%B9%D8%A9":          "/product/ساعة",
		"https://hala.com/?p=12&fbclid=x":                            "/?p=12",
		"https://hala.com?p=12":                                      "/?p=12",
		"/index.php?route=product/product&product_id=5":              "/index.php?product_id=5&route=product%2fproduct",
		"/about.html": "/about.html",
	}
	for in, want := range same {
		if got, ok := Key(in); !ok || got != want {
			t.Errorf("Key(%q) = %q %v, want %q", in, got, ok, want)
		}
	}
	for _, in := range []string{"", "/", "https://hala.com", "https://hala.com/?utm_source=fb", "/a%00b", "/%ff"} {
		if got, ok := Key(in); ok {
			t.Errorf("Key(%q) accepted as %q", in, got)
		}
	}
}

// A target is always a page of the store itself, so a saved link can never send a visitor elsewhere.
func TestTarget(t *testing.T) {
	ok := map[string]string{
		"/": "/", "/products": "/products", "/product/p1": "/product/p1", "/offer/": "/offer",
		"https://hala.com/product/p1?utm_source=x": "/product/p1", "/category/%D8%B3%D8%A7%D8%B9%D8%A7%D8%AA": "/category/ساعات",
		"https://evil.example/product/p1": "/product/p1",
	}
	for in, want := range ok {
		if got, valid := Target(in); !valid || got != want {
			t.Errorf("Target(%q) = %q %v, want %q", in, got, valid, want)
		}
	}
	for _, in := range []string{"//evil.example", `/\evil.example`, "https:evil", "/product/a/b", "/a/b", "evil.example", "/product/a%0d%0ab", "/%2fevil.example"} {
		if got, valid := Target(in); valid {
			t.Errorf("Target(%q) accepted as %q", in, got)
		}
	}
}
