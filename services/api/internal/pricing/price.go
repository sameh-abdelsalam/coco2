// Package pricing computes an order's money in one place for every channel: the store's checkout
// and the dashboard's create-order page. A browser only says what was chosen (products, shipping
// method, payment method and plan); the amounts always come from here (plan
// PLAN_server_calculations_2026-11-30, phase 1).
package pricing

import (
	"encoding/json"
	"math"
	"strings"

	"koko/services/api/internal/discounts"
	"koko/services/api/internal/integrations"
	"koko/services/api/internal/platform/money"
)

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

// DepositFromFlow reads the deposit rule from the store's saved order-flow settings (the deposit
// is on unless the merchant turned it off; the value is in pounds, or a percent).
func DepositFromFlow(raw json.RawMessage) DepositRule {
	var f struct {
		DepositEnabled *bool    `json:"depositEnabled"`
		DepositRule    string   `json:"depositRule"`
		DepositValue   *float64 `json:"depositValue"`
	}
	_ = json.Unmarshal(raw, &f)
	d := DepositRule{Enabled: f.DepositEnabled == nil || *f.DepositEnabled, Rule: f.DepositRule}
	if d.Rule == "" {
		d.Rule = "shipping"
	}
	if f.DepositValue != nil {
		if d.Rule == "percent" {
			d.Percent = *f.DepositValue
		} else {
			d.Value = money.Piasters(math.Round(*f.DepositValue * 100))
		}
	}
	return d
}

// Input is everything an order total depends on.
type Input struct {
	Products    money.Piasters            // the products' price, from the catalog
	Carrier     *integrations.Integration // the shipping method (nil: none)
	Payment     *integrations.Integration // nil or the cash-on-delivery app: pay on delivery
	Plan        string                    // asked plan: cod | wallet | deposit
	Governorate string
	Area        string
	Discount    *discounts.Discount // the code typed, already found by its code
	Deposit     DepositRule
	Today       string

	// Dashboard only: the shipping price the merchant typed instead of the method's price, the
	// deposit the merchant typed (0: the store's rule), and what the customer owes from earlier
	// returns, collected with this order.
	ShippingOverride *money.Piasters
	DepositOverride  money.Piasters
	Carried          money.Piasters
}

// Totals is the order's money.
type Totals struct {
	Products        money.Piasters `json:"products"`
	CodeDiscount    money.Piasters `json:"codeDiscount"`
	PrepaidDiscount money.Piasters `json:"prepaidDiscount"`
	Shipping        money.Piasters `json:"shipping"`
	FreeShipping    bool           `json:"freeShipping"`
	CodFee          money.Piasters `json:"codFee"`
	ExtraFee        money.Piasters `json:"extraFee"`
	Carried         money.Piasters `json:"carried,omitempty"`
	Total           money.Piasters `json:"total"`
	// Plan is the plan the order gets: cod, wallet (full transfer) or deposit.
	Plan string `json:"plan"`
	// PayNow is what the customer transfers before the order is prepared (full or deposit).
	PayNow money.Piasters `json:"payNow"`
	// PayOnDelivery is what the courier collects.
	PayOnDelivery money.Piasters `json:"payOnDelivery"`
}

// Problems are the reasons an order cannot be priced as asked; each channel words them for its own
// fields.
type Problems struct {
	Coupon          string          // why the discount code does not apply ("" when it does)
	DepositDisabled bool            // a deposit was asked but the store turned deposits off
	OverLimit       *money.Piasters // the payment method's maximum order, when exceeded
	NoShippingPrice bool            // the shipping method has no price for the governorate or area
	DepositMissing  bool            // the deposit comes to nothing
	DepositTooHigh  bool            // the deposit is the whole total or more
}

// Any reports whether there is a problem.
func (p Problems) Any() bool {
	return p.Coupon != "" || p.DepositDisabled || p.OverLimit != nil || p.NoShippingPrice || p.DepositMissing || p.DepositTooHigh
}

// ShippingPrice is the governorate or area price the store set on its shipping method; ok is false
// where the store set no price (no fixed fallback prices: owner, 2026-11-28).
func ShippingPrice(carrier *integrations.Integration, governorate, area string) (money.Piasters, bool) {
	if carrier == nil {
		return 0, false
	}
	r, ok := integrations.RatesFor(carrier.Settings.Rates, governorate, area)
	if !ok || r.Price == nil {
		return 0, false
	}
	return *r.Price, true
}

// Price computes the totals: products, then a discount code on the products, a prepaid discount for
// a full transfer, the shipping price of the governorate or area with free shipping and the cash on
// delivery fee, the payment method's extra fee, the amount carried from earlier returns, and the
// deposit.
func Price(in Input) (Totals, Problems) {
	t := Totals{Products: in.Products, Carried: in.Carried}
	var p Problems
	if in.Discount != nil {
		if reason := discounts.BlockedReason(*in.Discount, t.Products, in.Today); reason != "" {
			p.Coupon = reason
		} else {
			t.CodeDiscount = discounts.Amount(*in.Discount, t.Products)
		}
	}
	isWallet := in.Payment != nil && in.Payment.ID != CODMethod
	t.Plan = CODMethod
	if isWallet {
		t.Plan = "wallet"
		if in.Plan == "deposit" {
			if in.Deposit.Enabled {
				t.Plan = "deposit"
			} else {
				p.DepositDisabled = true
			}
		}
		terms := integrations.PaymentTerms(*in.Payment, t.Products)
		if terms.OverLimit && terms.Max != nil {
			p.OverLimit = terms.Max
		}
		t.ExtraFee = terms.ExtraFee
		if t.Plan == "wallet" {
			t.PrepaidDiscount = terms.Discount
		}
	}
	if strings.TrimSpace(in.Governorate) != "" {
		price, ok := ShippingPrice(in.Carrier, in.Governorate, in.Area)
		t.Shipping = price
		if in.Carrier != nil {
			q := integrations.ShippingQuote(*in.Carrier, in.Governorate, t.Products, t.Plan != "wallet", in.Area)
			t.FreeShipping, t.CodFee = q.IsFree, q.CodFee
			if q.IsFree {
				t.Shipping = 0
			}
		}
		switch {
		case in.ShippingOverride != nil:
			t.Shipping, t.FreeShipping = max(*in.ShippingOverride, 0), false
		case !ok:
			p.NoShippingPrice = true
		}
	}
	t.Total = max(t.Products-t.CodeDiscount-t.PrepaidDiscount+t.Shipping+t.CodFee+t.ExtraFee, 0) + t.Carried
	switch t.Plan {
	case "wallet":
		t.PayNow = t.Total
	case "deposit":
		t.PayNow = in.Deposit.Suggested(t.Total, t.Shipping)
		if in.DepositOverride > 0 {
			t.PayNow = in.DepositOverride
		}
		switch {
		case t.PayNow <= 0:
			p.DepositMissing = true
		case t.PayNow >= t.Total:
			p.DepositTooHigh = true
		}
		t.PayNow = min(t.PayNow, t.Total)
	}
	t.PayOnDelivery = t.Total - t.PayNow
	return t, p
}
