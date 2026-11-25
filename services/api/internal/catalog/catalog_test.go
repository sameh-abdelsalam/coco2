package catalog

import (
	"context"
	"testing"

	"github.com/google/uuid"
)

func TestCategoryRenameAndDeletePropagatesToProducts(t *testing.T) {
	ctx := context.Background()
	tid := uuid.New()
	s := NewMemStore()

	cat, _ := s.CreateCategory(ctx, tid, Category{Name: "أحذية", Slug: "shoes"})
	_, _ = s.CreateProduct(ctx, tid, Product{
		Name: "حذاء جلد", Code: "SH-1", Category: "أحذية",
		Variants: []ProductVariant{{ID: "v1", Name: "أسود / 42", SKU: "SH-1-B42", Price: 35000, Stock: 4}},
	})

	if _, err := s.UpdateCategory(ctx, tid, cat.ID, Category{Name: "أحذية رجالي", Slug: "men-shoes", Status: "published"}); err != nil {
		t.Fatal(err)
	}
	prods, _ := s.ListProducts(ctx, tid)
	if prods[0].Category != "أحذية رجالي" {
		t.Fatalf("expected renamed category on product, got %q", prods[0].Category)
	}

	if err := s.DeleteCategories(ctx, tid, []string{cat.ID}); err != nil {
		t.Fatal(err)
	}
	prods, _ = s.ListProducts(ctx, tid)
	if prods[0].Category != Uncategorized {
		t.Fatalf("expected %q after category delete, got %q", Uncategorized, prods[0].Category)
	}
}

func TestStockHoldReleaseAndShortages(t *testing.T) {
	products := []Product{
		{
			Name: "حذاء جلد",
			Variants: []ProductVariant{
				{Name: "أسود / 42", Price: 35000, Stock: 3},
			},
		},
	}

	short := StockShortages(products, []StockItem{{Name: "حذاء جلد", Variant: "أسود / 42", Quantity: 5}})
	if len(short) != 1 {
		t.Fatalf("expected 1 shortage, got %v", short)
	}

	HoldStock(products, []StockItem{{Name: "حذاء جلد", Variant: "أسود / 42", Quantity: 2}})
	if products[0].Variants[0].Stock != 1 {
		t.Fatalf("expected stock 1 after hold, got %d", products[0].Variants[0].Stock)
	}

	ReleaseStock(products, []StockItem{{Name: "حذاء جلد", Variant: "أسود / 42", Quantity: 2}})
	if products[0].Variants[0].Stock != 3 {
		t.Fatalf("expected stock 3 after release, got %d", products[0].Variants[0].Stock)
	}
}
