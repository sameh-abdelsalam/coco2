package catalog

// StockItem represents one line item for stock checks, holds, and releases.
type StockItem struct {
	Name     string
	Variant  string
	Quantity int
	// VariantID is the variant the order line was made for; stock moves by it, so renaming a
	// product never stops its pieces from coming back (audit A40). Empty for old lines: by name.
	VariantID string
}
