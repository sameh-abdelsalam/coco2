package catalog

import "coco/services/api/internal/platform/money"

const (
	Uncategorized = "بدون تصنيف"
	LowStockLimit = 5
)

type Category struct {
	ID          string `json:"id"`
	Number      string `json:"number"` // unified numbering (migration 0021)
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Description string `json:"description,omitempty"`
	Image       string `json:"image,omitempty"`
	Status      string `json:"status"` // published | hidden
}

type ProductVariant struct {
	ID             string          `json:"id"`
	Name           string          `json:"name"`
	SKU            string          `json:"sku"`
	Price          money.Piasters  `json:"price"`
	Stock          int             `json:"stock"`
	Image          string          `json:"image,omitempty"`
	CompareAtPrice *money.Piasters `json:"compareAtPrice,omitempty"`
	CostPrice      *money.Piasters `json:"costPrice,omitempty"`
	// KeepStock, on an edit: the merchant did not touch the quantity, so what is in stock now stays
	// (orders may have taken pieces since the page was opened) and Stock is not written.
	KeepStock bool `json:"keepStock,omitempty"`
}

type ProductFeature struct {
	Icon  string `json:"icon"`
	Title string `json:"title"`
	Text  string `json:"text"`
}

type ProductFAQ struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}

type ProductStorePage struct {
	// What Google shows for the product (owner, 2026-11-29); empty uses the name and the short description.
	SeoTitle         string           `json:"seoTitle,omitempty"`
	SeoDescription   string           `json:"seoDescription,omitempty"`
	Subtitle         string           `json:"subtitle,omitempty"`
	ShortDescription string           `json:"shortDescription,omitempty"`
	Keywords         []string         `json:"keywords,omitempty"`
	Features         []ProductFeature `json:"features,omitempty"`
	Reasons          []string         `json:"reasons,omitempty"`
	FAQ              []ProductFAQ     `json:"faq,omitempty"`
	ShippingPolicy   string           `json:"shippingPolicy,omitempty"`
	ReturnPolicy     string           `json:"returnPolicy,omitempty"`
}

type ProductShipping struct {
	Weight *float64 `json:"weight,omitempty"`
	Length *float64 `json:"length,omitempty"`
	Width  *float64 `json:"width,omitempty"`
	Height *float64 `json:"height,omitempty"`
}

type Product struct {
	ID          string            `json:"id"`
	Number      string            `json:"number"` // unified numbering (migration 0021)
	Name        string            `json:"name"`
	Code        string            `json:"code"`
	Category    string            `json:"category"`
	Image       string            `json:"image,omitempty"`
	Variants    []ProductVariant  `json:"variants"`
	Description string            `json:"description,omitempty"`
	Images      []string          `json:"images,omitempty"`
	Status      string            `json:"status,omitempty"` // published | draft
	HasVariants *bool             `json:"hasVariants,omitempty"`
	StorePage   *ProductStorePage `json:"storePage,omitempty"`
	Shipping    *ProductShipping  `json:"shipping,omitempty"`
}
