package storefront

import (
	"testing"

	"coco/services/api/internal/catalog"
)

// Split lines of one variant merge into one, and the merged quantity keeps the cap.
func TestCleanItemsMergesDuplicates(t *testing.T) {
	out, err := cleanItems([]CartItem{
		{ProductID: "p1", VariantID: "v1", Quantity: 60},
		{ProductID: "p1", VariantID: "v1", Quantity: 39},
		{ProductID: "p1", VariantID: "v2", Quantity: 1},
	})
	if err != nil || len(out) != 2 || out[0].Quantity != 99 {
		t.Fatalf("cleanItems = %+v, %v", out, err)
	}
	if _, err := cleanItems([]CartItem{
		{ProductID: "p1", VariantID: "v1", Quantity: 99},
		{ProductID: "p1", VariantID: "v1", Quantity: 99},
	}); err == nil {
		t.Fatal("198 of one variant in two lines accepted")
	}
}

// The same variant named by product id, by product number, and with the variant id left
// out is one variant: past 99 pieces together it is a problem checkout refuses.
func TestResolveCapsOneVariantNamedTwoWays(t *testing.T) {
	products := []catalog.Product{{ID: "p1", Number: "P-1", Name: "قميص", Status: "published",
		Variants: []catalog.ProductVariant{{ID: "v1", Name: "أساسي", Price: 10000, Stock: 500}}}}
	items := []CartItem{
		{ProductID: "p1", VariantID: "v1", Quantity: 99},
		{ProductID: "P-1", Quantity: 99},
	}
	_, _, problems := resolve(items, products, nil)
	if problems["products"] == "" {
		t.Fatal("198 of one variant under two names accepted")
	}
	_, _, problems = resolve(items[:1], products, nil)
	if len(problems) != 0 {
		t.Fatalf("99 of one variant refused: %v", problems)
	}
}

// Asking for more than the stock names the product and what is left; a sold-out one says so.
func TestResolveNamesTheShortProduct(t *testing.T) {
	yes := true
	products := []catalog.Product{{ID: "p1", Name: "شنطة", Status: "published", HasVariants: &yes,
		Variants: []catalog.ProductVariant{{ID: "v1", Name: "أسود", Price: 10000, Stock: 5}, {ID: "v3", Name: "كحلي", Price: 10000, Stock: 6}, {ID: "v2", Name: "بني", Price: 10000}}}}
	_, _, problems := resolve([]CartItem{{ProductID: "p1", VariantID: "v1", Quantity: 10}}, products, nil)
	if problems["products"] != "المتاح من «شنطة (أسود)» 5 فقط. قلل الكمية لإتمام الطلب." {
		t.Fatalf("short: %q", problems["products"])
	}
	// More than a few left: the number stays in the store.
	_, _, problems = resolve([]CartItem{{ProductID: "p1", VariantID: "v3", Quantity: 10}}, products, nil)
	if problems["products"] != "الكمية المطلوبة من «شنطة (كحلي)» غير متاحة. قلل الكمية لإتمام الطلب." {
		t.Fatalf("many left: %q", problems["products"])
	}
	_, _, problems = resolve([]CartItem{{ProductID: "p1", VariantID: "v2", Quantity: 1}}, products, nil)
	if problems["products"] != "نفد «شنطة (بني)». احذفه من السلة لإتمام الطلب." {
		t.Fatalf("sold out: %q", problems["products"])
	}
}
