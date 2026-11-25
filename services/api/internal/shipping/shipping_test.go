package shipping

import "testing"

func TestRatesForAndCharges(t *testing.T) {
	p1, p2, c1 := 60.0, 75.0, 50.0
	rates := map[string]GovernorateRate{
		"القاهرة": {
			Ships:          true,
			ShippingPrices: ShippingPrices{Price: &p1, Cost: &c1},
			Areas:          []ShippingArea{{Name: "التجمع الخامس", ShippingPrices: ShippingPrices{Price: &p2}}},
		},
	}
	ch := ComputeCharges(rates, CarrierFees{PickupMode: "per_shipment", PickupFee: 10, CollectionPercent: 2}, Billing{Mode: "deduct"}, "القاهرة", "التجمع الخامس", 500)
	if ch.Shipping != 50 || ch.Pickup != 10 || ch.Collection != 10 || ch.Billing != "deduct" {
		t.Fatalf("unexpected charges: %+v", ch)
	}
}
