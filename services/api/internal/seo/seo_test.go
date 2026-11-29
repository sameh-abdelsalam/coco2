package seo

import (
	"strings"
	"testing"
)

func TestRobots(t *testing.T) {
	got := Robots("https://hala.com", "")
	for _, want := range []string{"Disallow: /cart", "Disallow: /checkout", "Sitemap: https://hala.com/sitemap.xml"} {
		if !strings.Contains(got, want) {
			t.Errorf("store robots missing %q:\n%s", want, got)
		}
	}
	got = PlatformRobots("kokoorders.online")
	for _, want := range []string{"Allow: /store/", "Disallow: /store/*/cart", "Disallow: /api/", "Sitemap: https://kokoorders.online/sitemap.xml"} {
		if !strings.Contains(got, want) {
			t.Errorf("platform robots missing %q:\n%s", want, got)
		}
	}
}
