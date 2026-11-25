package shipping

import "math"

type ShippingPrices struct {
	Price         *float64 `json:"price,omitempty"`
	Cost          *float64 `json:"cost,omitempty"`
	ReturnPrice   *float64 `json:"returnPrice,omitempty"`
	ExchangePrice *float64 `json:"exchangePrice,omitempty"`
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

type CarrierFees struct {
	PickupMode        string  `json:"pickupMode"` // none | per_visit | per_shipment
	PickupFee         float64 `json:"pickupFee,omitempty"`
	CollectionPercent float64 `json:"collectionPercent,omitempty"`
	CollectionFixed   float64 `json:"collectionFixed,omitempty"`
}

type Billing struct {
	Mode         string  `json:"mode"` // deduct | prepaid | invoice
	Balance      float64 `json:"balance,omitempty"`
	LowBalanceAt float64 `json:"lowBalanceAt,omitempty"`
	Owed         float64 `json:"owed,omitempty"`
}

type Charges struct {
	Shipping   float64
	Pickup     float64
	Collection float64
	Billing    string
}

// RatesFor resolves governorate prices with optional area override.
func RatesFor(rates map[string]GovernorateRate, governorate, area string) (ShippingPrices, bool) {
	g, ok := rates[governorate]
	if !ok || !g.Ships {
		return ShippingPrices{}, false
	}
	res := g.ShippingPrices
	if area != "" {
		for _, a := range g.Areas {
			if a.Name == area {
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

// ComputeCharges calculates shipping cost, per-shipment pickup fee, and COD collection fee.
func ComputeCharges(rates map[string]GovernorateRate, fees CarrierFees, billing Billing, governorate, area string, dueOnDelivery float64) Charges {
	r, ok := RatesFor(rates, governorate, area)
	var shipCost float64
	if ok {
		if r.Cost != nil {
			shipCost = *r.Cost
		} else if r.Price != nil {
			shipCost = *r.Price
		}
	}
	var pickup float64
	if fees.PickupMode == "per_shipment" {
		pickup = fees.PickupFee
	}
	var coll float64
	if dueOnDelivery > 0 {
		coll = math.Round(dueOnDelivery*(fees.CollectionPercent/100.0)) + fees.CollectionFixed
	}
	mode := billing.Mode
	if mode == "" {
		mode = "deduct"
	}
	return Charges{Shipping: shipCost, Pickup: pickup, Collection: coll, Billing: mode}
}
