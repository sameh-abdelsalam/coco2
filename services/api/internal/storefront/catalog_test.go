package storefront

import (
	"math"
	"testing"

	"koko/services/api/internal/catalog"
)

// Three visible products (a draft and a hidden category's product are invisible) and one hidden
// category.
func testCatalog() ([]catalog.Product, []catalog.Category) {
	products := []catalog.Product{
		{ID: "p1", Number: "P-1", Name: "قميص أحمر", Category: "ملابس", Status: "published",
			Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 100, Stock: 3}}},
		{ID: "p2", Number: "P-2", Name: "قميص أزرق", Category: "ملابس", Status: "published",
			Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 200, Stock: 3}}},
		{ID: "p3", Number: "P-3", Name: "مسودة", Category: "ملابس", Status: "draft",
			Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 300, Stock: 3}}},
		{ID: "p4", Number: "P-4", Name: "دواء", Category: "أدوية", Status: "published",
			Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 400, Stock: 3}}},
		{ID: "p5", Number: "P-5", Name: "حذاء أخضر", Category: "أحذية", Status: "published",
			Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 500, Stock: 3}}},
	}
	categories := []catalog.Category{
		{ID: "c1", Name: "ملابس", Slug: "clothes", Status: "published"},
		{ID: "c2", Name: "أدوية", Slug: "medicine", Status: "hidden"},
		{ID: "c3", Name: "أحذية", Slug: "shoes", Status: "published"},
	}
	return products, categories
}

// A page past the last one is empty, and a page number big enough to overflow the offset
// arithmetic (the products handler caps nothing) is empty too — never a panic, never another
// page's data.
func TestListProductsPageBounds(t *testing.T) {
	products, categories := testCatalog()
	page := listProducts(products, categories, ProductQuery{Page: 2, Limit: 2})
	if len(page.Data) != 1 || page.Total != 3 || page.Data[0].ID != "p5" {
		t.Fatalf("page 2 of 3 products: %+v", page)
	}
	for _, n := range []int{4, 100, math.MaxInt} {
		if got := listProducts(products, categories, ProductQuery{Page: n, Limit: 1}); len(got.Data) != 0 {
			t.Fatalf("page %d returned %d products, want none", n, len(got.Data))
		}
	}
	// (2^61+1-1)*24 wraps around to 0, which used to answer with page 1's data.
	if got := listProducts(products, categories, ProductQuery{Page: (1 << 61) + 1, Limit: 24}); len(got.Data) != 0 {
		t.Fatalf("wrapping page returned %d products, want none", len(got.Data))
	}
}

// The theme shows each category's product count over the whole catalog: drafts and the products
// of hidden categories are not counted.
func TestCategoryCounts(t *testing.T) {
	products, categories := testCatalog()
	counts := categoryCounts(products, categories)
	if counts["ملابس"] != 2 || counts["أحذية"] != 1 || counts["أدوية"] != 0 {
		t.Fatalf("counts: %+v", counts)
	}
}
