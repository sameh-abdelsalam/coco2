package catalog

import (
	"context"
	"testing"

	"coco/services/api/internal/platform/money"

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

func TestValidateProductRejectsNegativeMoneyAndBadStatus(t *testing.T) {
	neg := money.Piasters(-100)
	errs := validateProduct(Product{Name: "قميص", Code: "SH-1", Status: "archived",
		Variants: []ProductVariant{{ID: "v1", Price: 10000, CompareAtPrice: &neg}, {ID: "v1", Price: 10000}}})
	if errs["status"] == "" || errs["variants"] == "" {
		t.Fatalf("errs = %v", errs)
	}
	if validCategoryStatus("publised") || !validCategoryStatus("hidden") || !validCategoryStatus("") {
		t.Fatal("category status check")
	}
}

// A price or stock past the bounds is a field message, not an overflowed cart total or a
// failed save.
func TestValidateProductRejectsAbsurdPriceAndStock(t *testing.T) {
	for _, v := range []ProductVariant{
		{Price: maxVariantPrice + 1, Stock: 1},
		{Price: 10000, Stock: maxVariantStock + 1},
	} {
		errs := validateProduct(Product{Name: "قميص", Code: "SH-1", Variants: []ProductVariant{v}})
		if errs["variants"] == "" {
			t.Fatalf("variant %+v accepted", v)
		}
	}
	errs := validateProduct(Product{Name: "قميص", Code: "SH-1",
		Variants: []ProductVariant{{Price: maxVariantPrice, Stock: maxVariantStock}}})
	if len(errs) != 0 {
		t.Fatalf("at the bounds refused: %v", errs)
	}
}
