package storefront

import (
	"testing"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
)

func p(v money.Piasters) *money.Piasters { return &v }

func carrierWith(price money.Piasters, freeFrom *money.Piasters) *integrations.Integration {
	return &integrations.Integration{ID: "own", Kind: "shipping", Name: "مناديب المتجر", Installed: true, Enabled: true,
		Settings: integrations.IntegrationSettings{
			Rates:    map[string]integrations.GovernorateRate{"القاهرة": {Ships: true, ShippingPrices: integrations.ShippingPrices{Price: p(price)}}},
			Policies: &integrations.ShippingPolicies{FreeShippingFrom: freeFrom},
		}}
}

func line(price money.Piasters, qty int) Line {
	return Line{Product: catalog.Product{Name: "عربية دريفت"}, Variant: catalog.ProductVariant{ID: "v1", Price: price, Stock: 10}, Quantity: qty}
}

// The same totals as the dashboard's create-order page for each way to pay.
func TestPrice(t *testing.T) {
	cod := &integrations.Integration{ID: CODMethod, Kind: "payment", Installed: true, Enabled: true, Settings: integrations.IntegrationSettings{ExtraFee: 1000}}
	wallet := &integrations.Integration{ID: "vodafone-cash", Kind: "payment", Installed: true, Enabled: true,
		Settings: integrations.IntegrationSettings{ExtraFee: 500, Accounts: []string{"01012345678"}, Prepay: &orders.PrepaySettings{Full: orders.PrepayOption{On: true, DiscountPercent: 10}, Shipping: orders.PrepayOption{On: true}}}}
	base := PriceInput{Lines: []Line{line(50000, 2)}, Carrier: carrierWith(6000, nil), Governorate: "القاهرة", COD: cod, Today: "2026-11-26"}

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

	// Shipping only: the shipping price now, the rest (with the cash fee) on delivery, no prepaid discount.
	in.Plan = "shipping"
	tot, errs = Price(in)
	if len(errs) != 0 || tot.PrepaidDiscount != 0 || tot.Plan != "deposit" || tot.PayNow != 6000 || tot.Total != 107500 || tot.PayOnDelivery != 101500 {
		t.Fatalf("shipping: %+v %v", tot, errs)
	}
	// The store follows the merchant: a method that asks the whole amount gives no part.
	in.Payment = &integrations.Integration{ID: "vodafone-cash", Kind: "payment", Installed: true, Enabled: true,
		Settings: integrations.IntegrationSettings{Accounts: []string{"01012345678"}, Prepay: &orders.PrepaySettings{Full: orders.PrepayOption{On: true}}}}
	if tot, _ = Price(in); tot.Plan != "wallet" {
		t.Fatalf("deposit given on a full-only method: %+v", tot)
	}

	// Free shipping from 800, and a 20% code on the products.
	in = base
	in.Carrier = carrierWith(6000, p(80000))
	in.Discount = &discounts.Discount{Code: "EID", Type: "percent", Value: 2000, Active: true} // 20%, in hundredths
	tot, errs = Price(in)
	// Cash on delivery, so the cash fee 10 stays: 1000 - 200 + 10.
	if len(errs) != 0 || !tot.FreeShipping || tot.Shipping != 0 || tot.CodeDiscount != 20000 || tot.Total != 81000 {
		t.Fatalf("free shipping and code: %+v %v", tot, errs)
	}

	// A governorate the store does not ship to.
	in = base
	in.Governorate = "أسوان"
	if _, errs = Price(in); errs["governorate"] == "" {
		t.Fatal("shipping to a governorate without a price")
	}
}

// Two companies with different governorates: the store lists both, each governorate priced by the
// company that serves it, with that company's free shipping and COD fee in the cart.
func TestShippingPerGovernorate(t *testing.T) {
	cod := &integrations.Integration{ID: CODMethod, Kind: "payment", Installed: true, Enabled: true, Settings: integrations.IntegrationSettings{ExtraFee: 1000}}
	cairo := *carrierWith(6000, nil)
	cairo.ID, cairo.Name, cairo.Number = "co_a", "سريع", "SH-101"
	aswan := integrations.Integration{ID: "co_b", Number: "SH-102", Kind: "shipping", Name: "الجنوب", Installed: true, Enabled: true,
		Settings: integrations.IntegrationSettings{
			Rates:    map[string]integrations.GovernorateRate{"أسوان": {Ships: true, ShippingPrices: integrations.ShippingPrices{Price: p(9000)}}},
			Policies: &integrations.ShippingPolicies{FreeShippingFrom: p(50000)},
		}}
	apps := []integrations.Integration{aswan, cairo}

	info := shippingInfo(apps)
	if len(info.Governorates) != 2 || info.Method != "" {
		t.Fatalf("governorates = %+v, method %q", info.Governorates, info.Method)
	}
	for _, g := range info.Governorates {
		if (g.Name == "القاهرة" && (g.Method != "سريع" || g.Price != 6000)) || (g.Name == "أسوان" && (g.Method != "الجنوب" || g.Price != 9000)) {
			t.Fatalf("wrong quote %+v", g)
		}
	}

	in := PriceInput{Lines: []Line{line(30000, 2)}, Governorate: "أسوان", COD: cod, Today: "2026-11-29"}
	in.Carrier = storeCarrier(apps, in.Governorate)
	tot, errs := Price(in)
	if len(errs) > 0 || !tot.FreeShipping || tot.Shipping != 0 || in.Carrier.ID != "co_b" {
		t.Fatalf("أسوان: %+v %v", tot, errs)
	}
	in.Governorate = "القاهرة"
	in.Carrier = storeCarrier(apps, in.Governorate)
	tot, _ = Price(in)
	if tot.Shipping != 6000 || tot.CodFee != 1000 || in.Carrier.ID != "co_a" {
		t.Fatalf("القاهرة: %+v", tot)
	}
	if storeCarrier(apps, "المنيا") != nil {
		t.Fatal("المنيا is not served")
	}
}
