// Package egypt holds the fixed lists about Egypt the server needs: the 27 governorates in the
// dashboard's order (the same list as order-catalog.ts in the dashboard). Shipping prices are
// never fixed here: each store sets its own on its shipping method.
package egypt

// Governorate is one governorate of Egypt.
type Governorate struct {
	Name string
}

// Governorates in the dashboard's order.
var Governorates = []Governorate{
	{"القاهرة"}, {"الجيزة"}, {"الإسكندرية"}, {"القليوبية"}, {"الشرقية"},
	{"الدقهلية"}, {"الغربية"}, {"المنوفية"}, {"البحيرة"}, {"كفر الشيخ"},
	{"دمياط"}, {"بورسعيد"}, {"الإسماعيلية"}, {"السويس"}, {"الفيوم"},
	{"بني سويف"}, {"المنيا"}, {"أسيوط"}, {"سوهاج"}, {"قنا"},
	{"الأقصر"}, {"أسوان"}, {"البحر الأحمر"}, {"مطروح"}, {"شمال سيناء"},
	{"جنوب سيناء"}, {"الوادي الجديد"},
}
