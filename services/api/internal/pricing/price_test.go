package pricing

import (
	"testing"

	"koko/services/api/internal/integrations"
	"koko/services/api/internal/platform/money"
)

func ptr(v money.Piasters) *money.Piasters { return &v }

func cairoCarrier(price money.Piasters, freeFrom, codFee *money.Piasters) *integrations.Integration {
	return &integrations.Integration{ID: "own", Kind: "shipping", Name: "مناديب المتجر", Installed: true, Enabled: true,
		Settings: integrations.IntegrationSettings{
			Rates:    map[string]integrations.GovernorateRate{"القاهرة": {Ships: true, ShippingPrices: integrations.ShippingPrices{Price: ptr(price)}}},
			Policies: &integrations.ShippingPolicies{FreeShippingFrom: freeFrom, CodFee: codFee},
		}}
}

var wallet = &integrations.Integration{ID: "vodafone-cash", Kind: "payment", Name: "فودافون كاش", Installed: true, Enabled: true,
	Settings: integrations.IntegrationSettings{PrepaidDiscount: 10, ExtraFee: 500, Accounts: []string{"01012345678"}}}

// The dashboard-only parts: a typed shipping price, a typed deposit, and the amount carried from
// earlier returns, which is added after every discount and counts in the deposit's total.
func TestPriceDashboardChoices(t *testing.T) {
	base := Input{Products: 100000, Carrier: cairoCarrier(6000, nil, ptr(1000)), Governorate: "القاهرة",
		Deposit: DepositRule{Enabled: true, Rule: "shipping"}, Today: "2026-11-30"}

	// A typed shipping price replaces the method's price; the cash fee stays.
	in := base
	in.ShippingOverride = ptr(2500)
	tot, p := Price(in)
	if p.Any() || tot.Shipping != 2500 || tot.CodFee != 1000 || tot.Total != 103500 || tot.Plan != "cod" {
		t.Fatalf("typed shipping: %+v %+v", tot, p)
	}

	// A typed price also covers a governorate the method has no price for.
	in = base
	in.Governorate, in.ShippingOverride = "أسوان", ptr(9000)
	if tot, p := Price(in); p.NoShippingPrice || tot.Shipping != 9000 {
		t.Fatalf("typed price for an unpriced governorate: %+v %+v", tot, p)
	}
	in.ShippingOverride = nil
	if _, p := Price(in); !p.NoShippingPrice {
		t.Fatal("an unpriced governorate with no typed price must be a problem")
	}

	// Free shipping from 500 is free, unless the merchant typed a price.
	in = base
	in.Carrier = cairoCarrier(6000, ptr(50000), nil)
	if tot, _ := Price(in); !tot.FreeShipping || tot.Shipping != 0 {
		t.Fatalf("free shipping: %+v", tot)
	}
	in.ShippingOverride = ptr(3000)
	if tot, _ := Price(in); tot.FreeShipping || tot.Shipping != 3000 {
		t.Fatalf("typed price over free shipping: %+v", tot)
	}

	// Carried: products 1000 + shipping 60 + cash fee 10 + carried 150.
	in = base
	in.Carried = 15000
	if tot, _ := Price(in); tot.Total != 122000 || tot.Carried != 15000 || tot.PayOnDelivery != 122000 {
		t.Fatalf("carried: %+v", tot)
	}

	// Deposit: the store's rule (the shipping price) unless the merchant typed one; never the whole total.
	in = base
	in.Payment, in.Plan = wallet, "deposit"
	tot, p = Price(in)
	if p.Any() || tot.Plan != "deposit" || tot.PayNow != 6000 || tot.PrepaidDiscount != 0 || tot.ExtraFee != 500 {
		t.Fatalf("deposit by rule: %+v %+v", tot, p)
	}
	in.DepositOverride = 20000
	if tot, p := Price(in); p.Any() || tot.PayNow != 20000 || tot.PayOnDelivery != tot.Total-20000 {
		t.Fatalf("typed deposit: %+v %+v", tot, p)
	}
	in.DepositOverride = 999999
	if tot, p := Price(in); !p.DepositTooHigh || tot.PayNow != tot.Total {
		t.Fatalf("deposit over the total: %+v %+v", tot, p)
	}
	in.DepositOverride = 0
	in.Deposit = DepositRule{Enabled: true, Rule: "fixed"}
	if _, p := Price(in); !p.DepositMissing {
		t.Fatal("a zero deposit must be a problem")
	}
	in.Deposit = DepositRule{Enabled: false}
	if tot, p := Price(in); !p.DepositDisabled || tot.Plan != "wallet" {
		t.Fatalf("deposit turned off: %+v %+v", tot, p)
	}
}

func TestDepositFromFlow(t *testing.T) {
	cases := []struct {
		raw  string
		want DepositRule
	}{
		{``, DepositRule{Enabled: true, Rule: "shipping"}},
		{`{"depositEnabled":false}`, DepositRule{Enabled: false, Rule: "shipping"}},
		{`{"depositRule":"fixed","depositValue":75.5}`, DepositRule{Enabled: true, Rule: "fixed", Value: 7550}},
		{`{"depositRule":"percent","depositValue":30}`, DepositRule{Enabled: true, Rule: "percent", Percent: 30}},
	}
	for _, c := range cases {
		if got := DepositFromFlow([]byte(c.raw)); got != c.want {
			t.Errorf("%s: got %+v, want %+v", c.raw, got, c.want)
		}
	}
}
