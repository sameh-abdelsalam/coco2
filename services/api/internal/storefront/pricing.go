package storefront

import (
	"koko/services/api/internal/catalog"
	"koko/services/api/internal/discounts"
	"koko/services/api/internal/integrations"
	"koko/services/api/internal/platform/money"
	"koko/services/api/internal/pricing"
)

// The server prices every store order itself: a store only says what the customer chose, never an
// amount. The rules live in internal/pricing, shared with the dashboard's create-order page; this
// file resolves the cart's lines and words the problems for the checkout fields.

// CODMethod is the id of the cash-on-delivery payment app.
const CODMethod = pricing.CODMethod

// DepositRule is the merchant's deposit setting (Settings > orders and payment).
type DepositRule = pricing.DepositRule

// Totals is the order's money as the customer sees it before ordering.
type Totals = pricing.Totals

// Line is one cart line resolved against the catalog.
type Line struct {
	Product  catalog.Product
	Variant  catalog.ProductVariant
	Quantity int
}

// PriceInput is everything a store order total depends on.
type PriceInput struct {
	Lines       []Line
	Carrier     *integrations.Integration // the store's shipping method (nil: none installed)
	Payment     *integrations.Integration // nil or the cash-on-delivery app: pay on delivery
	Plan        string                    // cod | wallet | deposit
	Governorate string
	Area        string
	Discount    *discounts.Discount // the code the customer typed, already found by its code
	Deposit     DepositRule
	Today       string
}

// FieldErrors maps a checkout field to its message.
type FieldErrors map[string]string

// Price computes the totals and checks the choices; errors are keyed by checkout field.
func Price(in PriceInput) (Totals, FieldErrors) {
	var products money.Piasters
	for _, l := range in.Lines {
		products += l.Variant.Price * money.Piasters(l.Quantity)
	}
	t, p := pricing.Price(pricing.Input{Products: products, Carrier: in.Carrier, Payment: in.Payment, Plan: in.Plan,
		Governorate: in.Governorate, Area: in.Area, Discount: in.Discount, Deposit: in.Deposit, Today: in.Today})
	errs := FieldErrors{}
	if p.Coupon != "" {
		errs["coupon"] = p.Coupon
	}
	if p.DepositDisabled {
		errs["plan"] = "الدفع الجزئي غير متاح في هذا المتجر."
	}
	if p.OverLimit != nil {
		errs["payment"] = "طريقة الدفع هذه متاحة للطلبات حتى " + p.OverLimit.Format() + " فقط."
	}
	if p.NoShippingPrice {
		errs["governorate"] = "لا يتوفر الشحن إلى هذه المحافظة."
	}
	if p.DepositMissing || p.DepositTooHigh {
		errs["plan"] = "الدفع الجزئي غير متاح لهذا الطلب، اختر التحويل الكامل أو الدفع عند الاستلام."
	}
	return t, errs
}
