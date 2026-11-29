package domains

import (
	"testing"
	"time"
)

func TestNormalize(t *testing.T) {
	ok := map[string]string{
		"Shop.Example.com":              "shop.example.com",
		"https://shop.example.com/path": "shop.example.com",
		"http://example.com.eg:443":     "example.com.eg",
		"www.example.com.":              "www.example.com",
	}
	for in, want := range ok {
		if got, err := Normalize(in, "kokoorders.online"); err != nil || got != want {
			t.Errorf("Normalize(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
	for _, in := range []string{"", "localhost", "1.2.3.4", "shop", "bad_name.com", "-a.com", "example.123"} {
		if _, err := Normalize(in, "kokoorders.online"); err != ErrInvalid {
			t.Errorf("Normalize(%q) = %v, want ErrInvalid", in, err)
		}
	}
	for _, in := range []string{"kokoorders.online", "store.kokoorders.online"} {
		if _, err := Normalize(in, "kokoorders.online"); err != ErrPlatform {
			t.Errorf("Normalize(%q) = %v, want ErrPlatform", in, err)
		}
	}
}

func TestRecords(t *testing.T) {
	sub := Records("shop.example.com", "kokoorders.online", []string{"203.0.113.7"})
	if len(sub) != 1 || sub[0].Type != "CNAME" || sub[0].Name != "shop" || sub[0].Value != "kokoorders.online" {
		t.Fatalf("sub domain: %+v", sub)
	}
	for _, apex := range []string{"example.com", "example.com.eg"} {
		r := Records(apex, "kokoorders.online", []string{"203.0.113.7", "2001:db8::1"})
		if len(r) != 1 || r[0].Type != "A" || r[0].Name != "@" || r[0].Value != "203.0.113.7" {
			t.Fatalf("%s: %+v", apex, r)
		}
	}
}

func TestNextCheck(t *testing.T) {
	if nextCheck(0) != time.Minute || nextCheck(1) != 2*time.Minute || nextCheck(20) != 30*time.Minute {
		t.Fatalf("backoff: %v %v %v", nextCheck(0), nextCheck(1), nextCheck(20))
	}
}

// An old store address moves to the same page on the store's own domain.
func TestRedirectTarget(t *testing.T) {
	cases := []struct{ uri, domain, want string }{
		{"/store/hala/", "hala.com", "https://hala.com/"},
		{"/store/hala", "hala.com", "https://hala.com/"},
		{"/store/hala/products/12?ref=fb", "hala.com", "https://hala.com/products/12?ref=fb"},
		{"/store/hala/products/12", "", ""},
		{"/other/hala", "hala.com", ""},
	}
	for _, c := range cases {
		if got := RedirectTarget(c.uri, c.domain); got != c.want {
			t.Errorf("RedirectTarget(%q, %q) = %q, want %q", c.uri, c.domain, got, c.want)
		}
	}
	if slugOf("/store/hala/products?x=1") != "hala" || slugOf("/store/hala?x=1") != "hala" {
		t.Error("slugOf")
	}
}
