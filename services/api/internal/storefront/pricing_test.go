package storefront

import (
	"testing"

	"koko/services/api/internal/catalog"
	"koko/services/api/internal/discounts"
	"koko/services/api/internal/integrations"
	"koko/services/api/internal/platform/money"
)

func p(v money.Piasters) *money.Piasters { return &v }

func carrierWith(price money.Piasters, freeFrom, codFee *money.Piasters) *integrations.Integration {
	return &integrations.Integration{ID: "own", Kind: "shipping", Name: "مناديب المتجر", Installed: true, Enabled: true,
		Settings: integrations.IntegrationSettings{
			Rates:    map[string]integrations.GovernorateRate{"القاهرة": {Ships: true, ShippingPrices: integrations.ShippingPrices{Price: p(price)}}},
			Policies: &integrations.ShippingPolicies{FreeShippingFrom: freeFrom, CodFee: codFee},
		}}
}

func line(price money.Piasters, qty int) Line {
	return Line{Product: catalog.Product{Name: "عربية دريفت"}, Variant: catalog.ProductVariant{ID: "v1", Price: price, Stock: 10}, Quantity: qty}
}

// The same totals as the dashboard's create-order page for each way to pay.
func TestPrice(t *testing.T) {
	wallet := &integrations.Integration{ID: "vodafone-cash", Kind: "payment", Installed: true, Enabled: true,
		Settings: integrations.IntegrationSettings{PrepaidDiscount: 10, ExtraFee: 500, Accounts: []string{"01012345678"}}}
	base := PriceInput{Lines: []Line{line(50000, 2)}, Carrier: carrierWith(6000, nil, p(1000)), Governorate: "القاهرة", Deposit: DepositRule{Enabled: true, Rule: "shipping"}, Today: "2026-11-26"}

	// Cash on delivery: products 1000 + shipping 60 + cash fee 10.
	tot, errs := Price(base)
	if len(errs) != 0 || tot.Products != 100000 || tot.Shipping != 6000 || tot.CodFee != 1000 || tot.Total != 107000 || tot.PayNow != 0 || tot.PayOnDelivery != 107000 {
		t.Fatalf("cod: %+v %v", tot, errs)
	}

	// Full transfer: 10% prepaid discount, extra fee 5, no cash fee, everything paid now.
	in := base
	in.Payment, in.Plan = wallet, "wallet"
	tot, errs = Price(in)
	if len(errs) != 0 || tot.PrepaidDiscount != 10000 || tot.CodFee != 0 || tot.ExtraFee != 500 || tot.Total != 96500 || tot.PayNow != 96500 || tot.PayOnDelivery != 0 {
		t.Fatalf("wallet: %+v %v", tot, errs)
	}

	// Deposit: the shipping price now, the rest (with the cash fee) on delivery, no prepaid discount.
	in.Plan = "deposit"
	tot, errs = Price(in)
	if len(errs) != 0 || tot.PrepaidDiscount != 0 || tot.PayNow != 6000 || tot.Total != 107500 || tot.PayOnDelivery != 101500 {
		t.Fatalf("deposit: %+v %v", tot, errs)
	}
	in.Deposit.Enabled = false
	if _, errs = Price(in); errs["plan"] == "" {
		t.Fatal("deposit allowed while the merchant turned it off")
	}

	// Free shipping from 800, and a 20% code on the products.
	in = base
	in.Carrier = carrierWith(6000, p(80000), nil)
	in.Discount = &discounts.Discount{Code: "EID", Type: "percent", Value: 2000, Active: true} // 20%, in hundredths
	tot, errs = Price(in)
	if len(errs) != 0 || !tot.FreeShipping || tot.Shipping != 0 || tot.CodeDiscount != 20000 || tot.Total != 80000 {
		t.Fatalf("free shipping and code: %+v %v", tot, errs)
	}

	// A governorate the store does not ship to.
	in = base
	in.Governorate = "أسوان"
	if _, errs = Price(in); errs["governorate"] == "" {
		t.Fatal("shipping to a governorate without a price")
	}
}
