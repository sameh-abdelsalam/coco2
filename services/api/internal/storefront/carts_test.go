package storefront

import "testing"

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
