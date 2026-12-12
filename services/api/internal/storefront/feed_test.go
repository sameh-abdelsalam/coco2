package storefront

import (
	"strings"
	"testing"
)

func TestBuildFeedAbsoluteImageAndID(t *testing.T) {
	page := ProductPage{Data: []Product{{ID: "p1", Name: "قميص", Image: "/img/p1.webp",
		Variants: []Variant{{Price: 10000, Availability: InStock}}}}}
	out, err := buildFeed(page, "متجر", "https://shop.example.com")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(out), "https://shop.example.com/img/p1.webp") ||
		!strings.Contains(string(out), "<g:id>p1-1</g:id>") {
		t.Fatalf("feed: %s", out)
	}
}
