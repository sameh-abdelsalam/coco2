// Package pricing computes an order's money in one place for every channel: the store's checkout
// and the dashboard's create-order page. A browser only says what was chosen (products, shipping
// method, payment method and plan); the amounts always come from here (plan
// PLAN_server_calculations_2026-11-30, phase 1).
package pricing

import (
	"strings"

	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
)

// CODMethod is the id of the cash-on-delivery payment app.
const CODMethod = "cod"

// Input is everything an order total depends on.
type Input struct {
	Products money.Piasters            // the products' price, from the catalog
	Carrier  *integrations.Integration // the shipping method (nil: none)
	Payment  *integrations.Integration // nil or the cash-on-delivery app: pay on delivery
	// COD is the cash on delivery app: its fee is the one cash on delivery fee, and its maximum
	// order value applies when nothing is transferred (2026-12-02).
	COD         *integrations.Integration
	Plan        string // asked plan: cod | wallet | shipping | deposit
	Governorate string
	Area        string
	Discount    *discounts.Discount // the code typed, already found by its code
	Today       string
	// StoreRules: a store checkout, where the customer gets only what the merchant offers
	// (Options); the dashboard's merchant chooses freely.
	StoreRules bool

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
	CodePercent     money.Piasters `json:"codePercent,omitempty"` // of a percent code
	PrepaidDiscount money.Piasters `json:"prepaidDiscount"`
	Shipping        money.Piasters `json:"shipping"`
	FreeShipping    bool           `json:"freeShipping"`
	CodFee          money.Piasters `json:"codFee"`
	ExtraFee        money.Piasters `json:"extraFee"`
	Carried         money.Piasters `json:"carried,omitempty"`
	Total           money.Piasters `json:"total"`
	// Plan is the plan the order gets: cod, wallet (full transfer) or deposit (a part ahead).
	Plan string `json:"plan"`
	// Choice is the option behind the plan: wallet, shipping or deposit ("" for cash on delivery).
	Choice string `json:"choice,omitempty"`
	// PayNow is what the customer transfers before the order is prepared (full or deposit).
	PayNow money.Piasters `json:"payNow"`
	// PayOnDelivery is what the courier collects.
	PayOnDelivery money.Piasters `json:"payOnDelivery"`

	rewardShipping bool // free shipping given by the option, not by the shipping method
}

// Problems are the reasons an order cannot be priced as asked; each channel words them for its own
// fields.
type Problems struct {
	Coupon          string          // why the discount code does not apply ("" when it does)
	OverLimit       *money.Piasters // the payment method's maximum order, when exceeded
	NoShippingPrice bool            // the shipping method has no price for the governorate or area
	DepositMissing  bool            // the deposit comes to nothing
	DepositTooHigh  bool            // the deposit is the whole total or more
}

// Any reports whether there is a problem.
func (p Problems) Any() bool {
	return p.Coupon != "" || p.OverLimit != nil || p.NoShippingPrice || p.DepositMissing || p.DepositTooHigh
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

// PayOption is one way to pay ahead as the customer sees it, with the order's money when picked.
type PayOption struct {
	ID            string         `json:"id"` // wallet | shipping | deposit
	PayNow        money.Piasters `json:"payNow"`
	PayOnDelivery money.Piasters `json:"payOnDelivery"`
	Discount      money.Piasters `json:"discount,omitempty"`
	FreeShipping  bool           `json:"freeShipping,omitempty"` // given by this option
}

// Options are the ways to pay ahead this order gets in the store, in a fixed order. Shipping only and
// the deposit need the merchant's minimum order, a real amount now and something left for delivery;
// when none of the offered ways fits, the order is paid in full.
func Options(in Input) []PayOption {
	if in.Payment == nil || in.Payment.ID == CODMethod {
		return nil
	}
	rules := orders.PrepayOf(in.Payment.Settings.Prepay)
	all := []PayOption{}
	for _, id := range []string{orders.PlanFull, orders.PlanShipping, orders.PlanDeposit} {
		if !rules.Option(id).On {
			continue
		}
		t, _ := price(in, id)
		part := id != orders.PlanFull
		if part && (t.PayNow <= 0 || t.PayOnDelivery <= 0 || t.Products-t.CodeDiscount < rules.PartMinOrder) {
			continue
		}
		all = append(all, optionOf(id, t))
	}
	if len(all) == 0 {
		t, _ := price(in, orders.PlanFull)
		all = append(all, optionOf(orders.PlanFull, t))
	}
	return all
}

func optionOf(id string, t Totals) PayOption {
	return PayOption{ID: id, PayNow: t.PayNow, PayOnDelivery: t.PayOnDelivery, Discount: t.PrepaidDiscount, FreeShipping: t.rewardShipping}
}

// Price computes the totals of the plan the order gets: in the store the customer's pick when it is
// offered, else the merchant's first choice, else the first one offered.
func Price(in Input) (Totals, Problems) {
	if in.Payment == nil || in.Payment.ID == CODMethod {
		return price(in, CODMethod)
	}
	rules := orders.PrepayOf(in.Payment.Settings.Prepay)
	if !in.StoreRules {
		if in.Plan == "deposit" {
			return price(in, rules.DashboardPart())
		}
		return price(in, orders.PlanFull)
	}
	opts := Options(in)
	for _, want := range []string{in.Plan, rules.DefaultChoice} {
		for _, o := range opts {
			if o.ID == want {
				return price(in, want)
			}
		}
	}
	return price(in, opts[0].ID)
}

// price computes the totals of one plan: products, then a discount code on the products, the shipping price of
// the governorate or area with free shipping, then the plan's reward (a discount on the products,
// free shipping), the cash on delivery fee when anything is paid on delivery (from the cash on delivery app only), the transfer
// method's extra fee, the amount carried from earlier returns, and the deposit.
func price(in Input, choice string) (Totals, Problems) {
	t := Totals{Products: in.Products, Carried: in.Carried}
	var p Problems
	if in.Discount != nil {
		if reason := discounts.BlockedReason(*in.Discount, t.Products, in.Today); reason != "" {
			p.Coupon = reason
		} else {
			t.CodeDiscount = discounts.Amount(*in.Discount, t.Products)
			if in.Discount.Type == "percent" && t.CodeDiscount > 0 { // nothing taken off: the order keeps no code
				t.CodePercent = in.Discount.Value
			}
		}
	}
	if strings.TrimSpace(in.Governorate) != "" {
		price, ok := ShippingPrice(in.Carrier, in.Governorate, in.Area)
		t.Shipping = price
		if in.Carrier != nil {
			if q := integrations.ShippingQuote(*in.Carrier, in.Governorate, t.Products, in.Area); q.IsFree {
				t.FreeShipping, t.Shipping = true, 0
			}
		}
		switch {
		case in.ShippingOverride != nil:
			t.Shipping, t.FreeShipping = max(*in.ShippingOverride, 0), false
		case !ok:
			p.NoShippingPrice = true
		}
	}

	t.Plan = CODMethod
	var rules orders.PrepaySettings
	if choice != CODMethod {
		rules = orders.PrepayOf(in.Payment.Settings.Prepay)
		t.Plan, t.Choice = "deposit", choice
		if choice == orders.PlanFull {
			t.Plan = "wallet"
		}
		terms := integrations.PaymentTerms(*in.Payment, t.Products)
		if terms.OverLimit && terms.Max != nil {
			p.OverLimit = terms.Max
		}
		t.ExtraFee = terms.ExtraFee
		// The reward belongs to an option the merchant offers; a price the merchant typed stays.
		if o := rules.Option(choice); o.On {
			t.PrepaidDiscount = min(o.Discount(t.Products), max(t.Products-t.CodeDiscount, 0))
			if o.FreeShipping && choice != orders.PlanShipping && in.ShippingOverride == nil && t.Shipping > 0 {
				t.Shipping, t.FreeShipping, t.rewardShipping = 0, true, true
			}
		}
	}
	// Something is paid on delivery (cash on delivery, or the rest after a deposit).
	if t.Plan != "wallet" && in.COD != nil {
		t.CodFee = max(in.COD.Settings.ExtraFee, 0)
		if max := in.COD.Settings.MaxOrderValue; t.Plan == CODMethod && max != nil && *max > 0 && t.Products > *max {
			p.OverLimit = max
		}
	}
	t.Total = max(t.Products-t.CodeDiscount-t.PrepaidDiscount+t.Shipping+t.CodFee+t.ExtraFee, 0) + t.Carried
	switch t.Plan {
	case "wallet":
		t.PayNow = t.Total
	case "deposit":
		t.PayNow = rules.PayNow(choice, t.Total, t.Shipping)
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
