package storefront

import (
	"coco/services/api/internal/catalog"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/pricing"
)

// The server prices every store order itself: a store only says what the customer chose, never an
// amount. The rules live in internal/pricing, shared with the dashboard's create-order page; this
// file resolves the cart's lines and words the problems for the checkout fields.

// CODMethod is the id of the cash-on-delivery payment app.
const CODMethod = pricing.CODMethod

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
	Plan        string                    // cod | wallet | shipping | deposit
	Governorate string
	Area        string
	Discount    *discounts.Discount       // the code the customer typed, already found by its code
	COD         *integrations.Integration // the cash on delivery app (its fee and maximum)
	Today       string
}

// FieldErrors maps a checkout field to its message.
type FieldErrors map[string]string

func (in PriceInput) pricing() pricing.Input {
	var products money.Piasters
	for _, l := range in.Lines {
		products += l.Variant.Price * money.Piasters(l.Quantity)
	}
	return pricing.Input{Products: products, Carrier: in.Carrier, Payment: in.Payment, Plan: in.Plan,
		Governorate: in.Governorate, Area: in.Area, Discount: in.Discount, COD: in.COD, Today: in.Today, StoreRules: true}
}

// Price computes the totals and checks the choices; errors are keyed by checkout field.
func Price(in PriceInput) (Totals, FieldErrors) {
	t, p := pricing.Price(in.pricing())

	errs := FieldErrors{}
	if p.Coupon != "" {
		errs["coupon"] = p.Coupon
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
