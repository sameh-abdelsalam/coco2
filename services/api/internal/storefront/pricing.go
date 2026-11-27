package storefront

import (
	"math"
	"strings"

	"koko/services/api/internal/catalog"
	"koko/services/api/internal/discounts"
	"koko/services/api/internal/integrations"
	"koko/services/api/internal/platform/egypt"
	"koko/services/api/internal/platform/money"
)

// The server prices every store order itself: a store only says what the customer chose, never an
// amount. The rules are the dashboard's create-order page (use-order-payment.ts and
// payment-options.ts): products, then a discount code on the products, a prepaid discount for a
// full transfer, the shipping price of the governorate or area with free shipping and the cash on
// delivery fee, the payment method's extra fee, and the deposit rule.

// CODMethod is the id of the cash-on-delivery payment app.
const CODMethod = "cod"

// DepositRule is the merchant's deposit setting (Settings > orders and payment).
type DepositRule struct {
	Enabled bool           `json:"enabled"`
	Rule    string         `json:"rule"` // shipping | fixed | percent
	Value   money.Piasters `json:"value,omitempty"`
	Percent float64        `json:"percent,omitempty"`
}

// Suggested is the deposit for an order total and shipping price.
func (d DepositRule) Suggested(total, shipping money.Piasters) money.Piasters {
	var raw money.Piasters
	switch d.Rule {
	case "fixed":
		raw = d.Value
	case "percent":
		raw = money.Piasters(math.Round(float64(total) * d.Percent / 100))
	default:
		raw = shipping
	}
	return min(max(raw, 0), total)
}

// Line is one cart line resolved against the catalog.
type Line struct {
	Product  catalog.Product
	Variant  catalog.ProductVariant
	Quantity int
}

// PriceInput is everything an order total depends on.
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

// Totals is the order's money as the customer sees it before ordering.
type Totals struct {
	Products        money.Piasters `json:"products"`
	CodeDiscount    money.Piasters `json:"codeDiscount"`
	PrepaidDiscount money.Piasters `json:"prepaidDiscount"`
	Shipping        money.Piasters `json:"shipping"`
	FreeShipping    bool           `json:"freeShipping"`
	CodFee          money.Piasters `json:"codFee"`
	ExtraFee        money.Piasters `json:"extraFee"`
	Total           money.Piasters `json:"total"`
	// PayNow is what the customer transfers before the order is prepared (full or deposit).
	PayNow money.Piasters `json:"payNow"`
	// PayOnDelivery is what the courier collects.
	PayOnDelivery money.Piasters `json:"payOnDelivery"`
}

// FieldErrors maps a checkout field to its message.
type FieldErrors map[string]string

// shippingPrice is the governorate or area price of the store's shipping method, falling back to
// the general list when the method has no price list at all; ok is false where it does not ship.
func shippingPrice(carrier *integrations.Integration, governorate, area string) (money.Piasters, bool) {
	if carrier == nil || len(carrier.Settings.Rates) == 0 {
		p := egypt.DefaultShipping(governorate)
		return p, p > 0
	}
	r, ok := integrations.RatesFor(carrier.Settings.Rates, governorate, area)
	if !ok || r.Price == nil {
		return 0, false
	}
	return *r.Price, true
}

// Price computes the totals and checks the choices; errors are keyed by checkout field.
func Price(in PriceInput) (Totals, FieldErrors) {
	t := Totals{}
	errs := FieldErrors{}
	for _, l := range in.Lines {
		t.Products += l.Variant.Price * money.Piasters(l.Quantity)
	}
	if in.Discount != nil {
		if reason := discounts.BlockedReason(*in.Discount, t.Products, in.Today); reason != "" {
			errs["coupon"] = reason
		} else {
			t.CodeDiscount = discounts.Amount(*in.Discount, t.Products)
		}
	}
	isWallet := in.Payment != nil && in.Payment.ID != CODMethod
	plan := CODMethod
	if isWallet {
		plan = "wallet"
		if in.Plan == "deposit" {
			if in.Deposit.Enabled {
				plan = "deposit"
			} else {
				errs["plan"] = "الدفع الجزئي غير متاح في هذا المتجر."
			}
		}
	}
	if isWallet {
		terms := integrations.PaymentTerms(*in.Payment, t.Products)
		if terms.OverLimit && terms.Max != nil {
			errs["payment"] = "طريقة الدفع هذه متاحة للطلبات حتى " + terms.Max.Format() + " فقط."
		}
		t.ExtraFee = terms.ExtraFee
		if plan == "wallet" {
			t.PrepaidDiscount = terms.Discount
		}
	}
	if strings.TrimSpace(in.Governorate) != "" {
		price, ok := shippingPrice(in.Carrier, in.Governorate, in.Area)
		if !ok {
			errs["governorate"] = "لا يتوفر الشحن إلى هذه المحافظة."
		}
		t.Shipping = price
		if in.Carrier != nil {
			q := integrations.ShippingQuote(*in.Carrier, in.Governorate, t.Products, plan != "wallet", in.Area)
			t.FreeShipping, t.CodFee = q.IsFree, q.CodFee
			if q.IsFree {
				t.Shipping = 0
			}
		}
	}
	t.Total = max(t.Products-t.CodeDiscount-t.PrepaidDiscount+t.Shipping+t.CodFee+t.ExtraFee, 0)
	switch plan {
	case "wallet":
		t.PayNow = t.Total
	case "deposit":
		t.PayNow = in.Deposit.Suggested(t.Total, t.Shipping)
		if t.PayNow <= 0 || t.PayNow >= t.Total {
			errs["plan"] = "الدفع الجزئي غير متاح لهذا الطلب، اختر التحويل الكامل أو الدفع عند الاستلام."
		}
	}
	t.PayOnDelivery = t.Total - t.PayNow
	return t, errs
}
