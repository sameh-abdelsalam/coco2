package integrations

import (
	"testing"

	"koko/services/api/internal/platform/money"
)

func ptr(v money.Piasters) *money.Piasters { return &v }

func TestRatesForAndQuote(t *testing.T) {
	app := Integration{
		ID:   "bosta",
		Kind: "shipping",
		Name: "بوسطة",
		Settings: IntegrationSettings{
			Billing: &ShippingBilling{Mode: "deduct"},
			Fees:    &CarrierFees{PickupMode: "per_shipment", PickupFee: 1000, CollectionPercent: 2, CollectionFixed: 500},
			Rates: map[string]GovernorateRate{
				"القاهرة": {
					Ships:          true,
					ShippingPrices: ShippingPrices{Price: ptr(6000), Cost: ptr(5000)},
					Areas: []ShippingArea{
						{Name: "التجمع الخامس", ShippingPrices: ShippingPrices{Price: ptr(7500), Cost: ptr(6500)}},
					},
				},
			},
		},
	}

	q := Quote(app, "القاهرة", "التجمع الخامس", 50000)
	if q.Shipping != 6500 || q.Pickup != 1000 || q.Collection != 1500 || q.Billing != "deduct" {
		t.Fatalf("unexpected quote: %+v", q)
	}
}

func TestShippingQuoteAndPaymentTerms(t *testing.T) {
	shipApp := Integration{
		ID:   "bosta",
		Name: "بوسطة",
		Settings: IntegrationSettings{
			Policies: &ShippingPolicies{FreeShippingFrom: ptr(100000), CodFee: ptr(1500)},
			Rates: map[string]GovernorateRate{
				"الجيزة": {Ships: true, ShippingPrices: ShippingPrices{Price: ptr(6000)}},
			},
		},
	}

	res := ShippingQuote(shipApp, "الجيزة", 120000, true, "")
	if !res.IsFree || res.Price != 0 || res.CodFee != 1500 {
		t.Fatalf("unexpected shipping quote: %+v", res)
	}

	payApp := Integration{
		ID: "instapay",
		Settings: IntegrationSettings{
			PrepaidDiscount: 5,
			ExtraFee:        0,
			MaxOrderValue:   ptr(500000),
			Accounts:        []string{"shop@instapay", " "},
		},
	}
	terms := PaymentTerms(payApp, 200000)
	if terms.Discount != 10000 || terms.OverLimit || len(terms.Accounts) != 1 {
		t.Fatalf("unexpected payment terms: %+v", terms)
	}
}
