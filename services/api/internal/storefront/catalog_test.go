package storefront

import (
	"math"
	"testing"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/platform/money"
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
	if got := listProducts(products, categories, ProductQuery{Limit: maxPage}); got.Limit != maxPage {
		t.Fatalf("limit %d, want %d", got.Limit, maxPage)
	}
	// (2^61+1-1)*24 wraps around to 0, which used to answer with page 1's data.
	if got := listProducts(products, categories, ProductQuery{Page: (1 << 61) + 1, Limit: 24}); len(got.Data) != 0 {
		t.Fatalf("wrapping page returned %d products, want none", len(got.Data))
	}
}

// Sorting by price orders the whole list before it is cut into pages.
func TestSortByPriceAcrossPages(t *testing.T) {
	products := []catalog.Product{}
	for i, price := range []int{300, 100, 200} {
		products = append(products, catalog.Product{ID: string(rune('a' + i)), Variants: []catalog.ProductVariant{{Price: money.Piasters(price), Stock: 1}}})
	}
	for sort, want := range map[string]string{"": "abc", "price_asc": "bca", "price_desc": "acb"} {
		got := ""
		for page := 1; page <= 3; page++ {
			for _, p := range listProducts(products, nil, ProductQuery{Sort: sort, Page: page, Limit: 1}).Data {
				got += p.ID
			}
		}
		if got != want {
			t.Errorf("sort %q: %s, want %s", sort, got, want)
		}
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

// Only published records show: an archived or typo'd status stays off the store, search
// matches code and Arabic spelling variants, and PriceFrom is a price still buyable.
func TestPublishedOnlySearchAndPriceFrom(t *testing.T) {
	products, categories := testCatalog()
	products = append(products, catalog.Product{ID: "p6", Name: "قديم", Category: "ملابس", Status: "archived",
		Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 50, Stock: 3}}})
	if page := listProducts(products, categories, ProductQuery{}); page.Total != 3 {
		t.Fatalf("archived product listed: total %d", page.Total)
	}
	if page := listProducts(products, categories, ProductQuery{Search: "قميص احمر"}); page.Total != 1 || page.Data[0].ID != "p1" {
		t.Fatalf("hamza-less search: %+v", page)
	}
	if page := listProducts(products, categories, ProductQuery{Search: "P-٢"}); page.Total != 1 || page.Data[0].ID != "p2" {
		t.Fatalf("Arabic-digit code search: %+v", page)
	}
	if page := listProducts(products, categories, ProductQuery{Search: "أحمر قميص"}); page.Total != 1 || page.Data[0].ID != "p1" {
		t.Fatalf("words in another order: %+v", page)
	}
	if page := listProducts(products, categories, ProductQuery{MinPrice: 200, MaxPrice: 500}); page.Total != 2 || page.Data[0].ID != "p2" {
		t.Fatalf("price range, both ends included: %+v", page)
	}
	p := publicProduct(catalog.Product{Variants: []catalog.ProductVariant{
		{Name: "صغير", Price: 10000, Stock: 0},
		{Name: "كبير", Price: 20000, Stock: 2},
	}})
	if p.PriceFrom != 20000 || !p.Available {
		t.Fatalf("PriceFrom = %v available %v, want the buyable 20000", p.PriceFrom, p.Available)
	}
}
