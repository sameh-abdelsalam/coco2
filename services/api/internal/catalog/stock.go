package catalog

import (
	"fmt"

	"koko/services/api/internal/platform/money"
)

// StockItem represents one line item for stock checks, holds, and releases.
type StockItem struct {
	Name     string
	Variant  string
	Quantity int
	// VariantID is the variant the order line was made for; stock moves by it, so renaming a
	// product never stops its pieces from coming back (audit A40). Empty for old lines: by name.
	VariantID string
}

// FindVariant locates a product and variant index by product name and optional variant name.
func FindVariant(products []Product, name, variant string) (prodIdx, varIdx int, ok bool) {
	for pi, p := range products {
		if p.Name != name {
			continue
		}
		if len(p.Variants) == 0 {
			return -1, -1, false
		}
		if variant == "" {
			return pi, 0, true
		}
		for vi, v := range p.Variants {
			if v.Name == variant {
				return pi, vi, true
			}
		}
		return pi, 0, true
	}
	return -1, -1, false
}

// StockShortages returns human-readable Arabic shortage descriptions for items lacking stock.
func StockShortages(products []Product, items []StockItem) []string {
	var short []string
	for _, it := range items {
		pi, vi, ok := FindVariant(products, it.Name, it.Variant)
		if !ok {
			continue
		}
		avail := products[pi].Variants[vi].Stock
		if avail < it.Quantity {
			label := it.Name
			if it.Variant != "" {
				label += " (" + it.Variant + ")"
			}
			short = append(short, fmt.Sprintf("%s: المتاح %d والمطلوب %d", label, avail, it.Quantity))
		}
	}
	return short
}

// HoldStock decrements stock for each item (floor 0).
func HoldStock(products []Product, items []StockItem) {
	for _, it := range items {
		pi, vi, ok := FindVariant(products, it.Name, it.Variant)
		if !ok {
			continue
		}
		s := products[pi].Variants[vi].Stock - it.Quantity
		if s < 0 {
			s = 0
		}
		products[pi].Variants[vi].Stock = s
	}
}

// ReleaseStock increments stock for each item.
func ReleaseStock(products []Product, items []StockItem) {
	for _, it := range items {
		pi, vi, ok := FindVariant(products, it.Name, it.Variant)
		if !ok {
			continue
		}
		products[pi].Variants[vi].Stock += it.Quantity
	}
}

// UnitCostOf returns the purchase cost the merchant set; zero (unknown) when none is set. A cost is
// never guessed (audit A41: 55% of the price was used).
func UnitCostOf(products []Product, name, variant string) money.Piasters {
	pi, vi, ok := FindVariant(products, name, variant)
	if !ok {
		return 0
	}
	v := products[pi].Variants[vi]
	if v.CostPrice != nil {
		return *v.CostPrice
	}
	return 0
}

// PiecesCost returns total purchase cost for a slice of items.
func PiecesCost(products []Product, items []StockItem) money.Piasters {
	var total money.Piasters
	for _, it := range items {
		total += UnitCostOf(products, it.Name, it.Variant) * money.Piasters(it.Quantity)
	}
	return total
}
