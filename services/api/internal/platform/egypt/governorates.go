// Package egypt holds the fixed lists about Egypt the server needs: the 27 governorates in the
// dashboard's order, with the general shipping price used when a shipping method has no price list
// (the same list and prices as order-catalog.ts in the dashboard).
package egypt

import "koko/services/api/internal/platform/money"

// Governorate is one governorate with its general shipping price.
type Governorate struct {
	Name     string
	Shipping money.Piasters
}

// Governorates in the dashboard's order.
var Governorates = []Governorate{
	{"القاهرة", 6000}, {"الجيزة", 6000}, {"الإسكندرية", 7000}, {"القليوبية", 6500}, {"الشرقية", 7500},
	{"الدقهلية", 7500}, {"الغربية", 7500}, {"المنوفية", 7500}, {"البحيرة", 7500}, {"كفر الشيخ", 8000},
	{"دمياط", 8000}, {"بورسعيد", 8000}, {"الإسماعيلية", 8000}, {"السويس", 8000}, {"الفيوم", 8500},
	{"بني سويف", 8500}, {"المنيا", 9000}, {"أسيوط", 9500}, {"سوهاج", 10000}, {"قنا", 10000},
	{"الأقصر", 10500}, {"أسوان", 11000}, {"البحر الأحمر", 11500}, {"مطروح", 11500}, {"شمال سيناء", 12000},
	{"جنوب سيناء", 12000}, {"الوادي الجديد", 12500},
}

// DefaultShipping is the general shipping price of a governorate (0 when unknown).
func DefaultShipping(name string) money.Piasters {
	for _, g := range Governorates {
		if g.Name == name {
			return g.Shipping
		}
	}
	return 0
}
