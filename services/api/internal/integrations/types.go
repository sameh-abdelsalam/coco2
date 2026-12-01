package integrations

import (
	"math"
	"strings"

	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/money"
)

type CostPolicy struct {
	Rule        string         `json:"rule"` // store | customer_full | customer_half | customer_fixed
	FixedAmount money.Piasters `json:"fixedAmount,omitempty"`
}

type ShippingPrices struct {
	Price         *money.Piasters `json:"price,omitempty"`
	Cost          *money.Piasters `json:"cost,omitempty"`
	ReturnPrice   *money.Piasters `json:"returnPrice,omitempty"`
	ExchangePrice *money.Piasters `json:"exchangePrice,omitempty"`
}

type ShippingArea struct {
	Name string `json:"name"`
	ShippingPrices
}

type GovernorateRate struct {
	Ships bool           `json:"ships"`
	Areas []ShippingArea `json:"areas"`
	ShippingPrices
}

type ShippingPolicies struct {
	FreeShippingFrom *money.Piasters `json:"freeShippingFrom,omitempty"`
	CodFee           *money.Piasters `json:"codFee,omitempty"`
	Refusal          CostPolicy      `json:"refusal"`
	Returns          CostPolicy      `json:"returns"`
	Exchange         CostPolicy      `json:"exchange"`
	// StoreFault: who pays a return or an exchange when the fault is the store's; nil = the store.
	StoreFault *CostPolicy `json:"storeFault,omitempty"`
}

// ShippingBilling is how the store pays a shipping company (billing.go has the modes and rules).
// Balance and Owed are kept by the server from the account movements; a settings save never
// changes them.
type ShippingBilling struct {
	Mode string `json:"mode"` // deduct | per_shipment | prepaid | deposit | invoice
	// deduct: how often the company remits the cash it collected, less its fees.
	Settlement string `json:"settlement,omitempty"` // daily | weekly | every_days
	SettleDays int    `json:"settleDays,omitempty"` // every_days only
	// per_shipment: how and when the store pays each shipment.
	PayMethod string `json:"payMethod,omitempty"` // wallet | instapay | cash_courier | cash_branch
	PayTiming string `json:"payTiming,omitempty"` // at_pickup | later
	// deposit: the fixed amount the company holds.
	DepositAmount money.Piasters `json:"depositAmount,omitempty"`
	Balance       money.Piasters `json:"balance,omitempty"`      // prepaid and deposit
	LowBalanceAt  money.Piasters `json:"lowBalanceAt,omitempty"` // prepaid and deposit
	Owed          money.Piasters `json:"owed,omitempty"`         // invoice, and per_shipment paid later
}

type CarrierFees struct {
	PickupMode        string         `json:"pickupMode"` // none | per_visit | per_shipment
	PickupFee         money.Piasters `json:"pickupFee,omitempty"`
	CollectionPercent float64        `json:"collectionPercent,omitempty"`
	CollectionFixed   money.Piasters `json:"collectionFixed,omitempty"`
}

type Courier struct {
	Name  string `json:"name"`
	Phone string `json:"phone"`
}

type IntegrationSettings struct {
	Billing         *ShippingBilling           `json:"billing,omitempty"`
	Fees            *CarrierFees               `json:"fees,omitempty"`
	IsDefault       bool                       `json:"isDefault,omitempty"`
	Policies        *ShippingPolicies          `json:"policies,omitempty"`
	Rates           map[string]GovernorateRate `json:"rates,omitempty"`
	Accounts        []string                   `json:"accounts,omitempty"`
	PrepaidDiscount float64                    `json:"prepaidDiscount,omitempty"`
	ExtraFee        money.Piasters             `json:"extraFee,omitempty"`
	MaxOrderValue   *money.Piasters            `json:"maxOrderValue,omitempty"`
	Couriers        []Courier                  `json:"couriers,omitempty"`
	CompanyName     string                     `json:"companyName,omitempty"`
	ContactPhone    string                     `json:"contactPhone,omitempty"`
	AccountNumber   string                     `json:"accountNumber,omitempty"`
	PickupAddress   string                     `json:"pickupAddress,omitempty"`
	DeliveryDays    string                     `json:"deliveryDays,omitempty"`
	CollectsCash    bool                       `json:"collectsCash,omitempty"`
}

type Integration struct {
	ID        string              `json:"id"`
	Number    string              `json:"number"` // unified numbering (migration 0021)
	Kind      string              `json:"kind"`   // payment | shipping
	Name      string              `json:"name"`
	Installed bool                `json:"installed"`
	Enabled   bool                `json:"enabled"`
	Settings  IntegrationSettings `json:"settings"`
}

// RatesFor resolves governorate prices with optional area override.
func RatesFor(rates map[string]GovernorateRate, governorate, area string) (ShippingPrices, bool) {
	g, ok := rates[governorate]
	if !ok || !g.Ships {
		return ShippingPrices{}, false
	}
	res := g.ShippingPrices
	trimmed := strings.TrimSpace(area)
	if trimmed != "" {
		for _, a := range g.Areas {
			if strings.TrimSpace(a.Name) == trimmed {
				if a.Price != nil {
					res.Price = a.Price
				}
				if a.Cost != nil {
					res.Cost = a.Cost
				}
				if a.ReturnPrice != nil {
					res.ReturnPrice = a.ReturnPrice
				}
				if a.ExchangePrice != nil {
					res.ExchangePrice = a.ExchangePrice
				}
				break
			}
		}
	}
	return res, true
}

// Quote computes shipping cost, pickup fee, collection fee, and billing mode for a shipment.
func Quote(app Integration, governorate, area string, due money.Piasters) orders.CarrierQuote {
	r, ok := RatesFor(app.Settings.Rates, governorate, area)
	var shipCost money.Piasters
	if ok {
		if r.Cost != nil {
			shipCost = *r.Cost
		} else if r.Price != nil {
			shipCost = *r.Price
		}
	}
	var pickup money.Piasters
	if app.Settings.Fees != nil && app.Settings.Fees.PickupMode == "per_shipment" {
		pickup = app.Settings.Fees.PickupFee
	}
	var coll money.Piasters
	if due > 0 && app.Settings.Fees != nil {
		pct := money.Piasters(math.Round(float64(due) * (app.Settings.Fees.CollectionPercent / 100.0)))
		coll = pct + app.Settings.Fees.CollectionFixed
	}
	mode := "deduct"
	if app.Settings.Billing != nil && app.Settings.Billing.Mode != "" {
		mode = app.Settings.Billing.Mode
	}
	return orders.CarrierQuote{
		Shipping:   shipCost,
		Pickup:     pickup,
		Collection: coll,
		Billing:    mode,
		Unpriced:   !ok || (r.Cost == nil && r.Price == nil),
	}
}

type ShippingQuoteResult struct {
	Price   money.Piasters `json:"price"`
	CodFee  money.Piasters `json:"codFee"`
	IsFree  bool           `json:"isFree"`
	FromApp bool           `json:"fromApp"`
	AppName string         `json:"appName"`
}

func ShippingQuote(app Integration, governorate string, productsTotal money.Piasters, payOnDelivery bool, area string) ShippingQuoteResult {
	r, ok := RatesFor(app.Settings.Rates, governorate, area)
	var base money.Piasters
	fromApp := false
	if ok && r.Price != nil {
		base = *r.Price
		fromApp = true
	}
	var isFree bool
	var codFee money.Piasters
	if app.Settings.Policies != nil {
		if app.Settings.Policies.FreeShippingFrom != nil && *app.Settings.Policies.FreeShippingFrom > 0 && productsTotal >= *app.Settings.Policies.FreeShippingFrom {
			isFree = true
			base = 0
		}
		if payOnDelivery && app.Settings.Policies.CodFee != nil {
			codFee = *app.Settings.Policies.CodFee
		}
	}
	return ShippingQuoteResult{
		Price:   base,
		CodFee:  codFee,
		IsFree:  isFree,
		FromApp: fromApp,
		AppName: app.Name,
	}
}

type PaymentTermsResult struct {
	Discount  money.Piasters  `json:"discount"`
	ExtraFee  money.Piasters  `json:"extraFee"`
	OverLimit bool            `json:"overLimit"`
	Max       *money.Piasters `json:"max,omitempty"`
	Accounts  []string        `json:"accounts"`
}

func PaymentTerms(app Integration, productsTotal money.Piasters) PaymentTermsResult {
	discount := money.Piasters(math.Round(float64(productsTotal) * (app.Settings.PrepaidDiscount / 100.0)))
	var overLimit bool
	if app.Settings.MaxOrderValue != nil && *app.Settings.MaxOrderValue > 0 && productsTotal > *app.Settings.MaxOrderValue {
		overLimit = true
	}
	var accounts []string
	for _, a := range app.Settings.Accounts {
		if t := strings.TrimSpace(a); t != "" {
			accounts = append(accounts, t)
		}
	}
	return PaymentTermsResult{
		Discount:  discount,
		ExtraFee:  app.Settings.ExtraFee,
		OverLimit: overLimit,
		Max:       app.Settings.MaxOrderValue,
		Accounts:  accounts,
	}
}
