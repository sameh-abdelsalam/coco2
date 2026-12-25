package pricing

import (
	"testing"

	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
)

func ptr(v money.Piasters) *money.Piasters { return &v }

func cairoCarrier(price money.Piasters, freeFrom *money.Piasters) *integrations.Integration {
	return &integrations.Integration{ID: "own", Kind: "shipping", Name: "مناديب المتجر", Installed: true, Enabled: true,
		Settings: integrations.IntegrationSettings{
			Rates:    map[string]integrations.GovernorateRate{"القاهرة": {Ships: true, ShippingPrices: integrations.ShippingPrices{Price: ptr(price)}}},
			Policies: &integrations.ShippingPolicies{FreeShippingFrom: freeFrom},
		}}
}

// codApp is the cash on delivery app: its fee is the one cash on delivery fee (2026-12-02).
func codApp(fee money.Piasters) *integrations.Integration {
	return &integrations.Integration{ID: CODMethod, Kind: "payment", Name: "الدفع عند الاستلام", Installed: true, Enabled: true,
		Settings: integrations.IntegrationSettings{ExtraFee: fee}}
}

func walletWith(p *orders.PrepaySettings) *integrations.Integration {
	return &integrations.Integration{ID: "vodafone-cash", Kind: "payment", Name: "فودافون كاش", Installed: true, Enabled: true,
		Settings: integrations.IntegrationSettings{PrepaidDiscount: 10, ExtraFee: 500, Accounts: []string{"01012345678"}, Prepay: p}}
}

// The dashboard-only parts: a typed shipping price, a typed deposit, and the amount carried from
// earlier returns, which is added after every discount and counts in the deposit's total.
func TestPriceDashboardChoices(t *testing.T) {
	base := Input{Products: 100000, Carrier: cairoCarrier(6000, nil), COD: codApp(1000), Governorate: "القاهرة", Today: "2026-11-30"}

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
	in.Carrier = cairoCarrier(6000, ptr(50000))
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

	// Deposit: the method's rule (the shipping price) unless the merchant typed one; never the whole
	// total. The rest is paid on delivery, so the cash fee applies.
	in = base
	in.Payment, in.Plan = walletWith(nil), "deposit"
	tot, p = Price(in)
	if p.Any() || tot.Plan != "deposit" || tot.PayNow != 6000 || tot.PrepaidDiscount != 0 || tot.ExtraFee != 500 || tot.CodFee != 1000 {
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
	in.Payment = walletWith(&orders.PrepaySettings{Mode: "choice", DepositRule: "fixed"})
	if _, p := Price(in); !p.DepositMissing {
		t.Fatal("a zero deposit must be a problem")
	}
	// The dashboard's merchant may take a deposit even where the store asks the whole amount.
	in.Payment = walletWith(&orders.PrepaySettings{Mode: "full"})
	if tot, _ := Price(in); tot.Plan != "deposit" {
		t.Fatalf("dashboard deposit on a full-only method: %+v", tot)
	}
}

// In the store the merchant's mode decides what the customer pays ahead (owner, 2026-12-02).
func TestStorePlanFollowsTheMerchant(t *testing.T) {
	base := Input{Products: 100000, Carrier: cairoCarrier(6000, nil), COD: codApp(1000), Governorate: "القاهرة", Today: "2026-12-02", StoreRules: true}
	plan := func(p *orders.PrepaySettings, asked string) Totals {
		t.Helper()
		in := base
		in.Payment, in.Plan = walletWith(p), asked
		tot, _ := Price(in)
		return tot
	}
	if tot := plan(&orders.PrepaySettings{Mode: "full"}, "deposit"); tot.Plan != "wallet" || tot.PayNow != tot.Total || tot.CodFee != 0 {
		t.Fatalf("full only: %+v", tot)
	}
	if tot := plan(&orders.PrepaySettings{Mode: "deposit", DepositRule: "percent", DepositPercent: 20}, "wallet"); tot.Plan != "deposit" || tot.PayNow != tot.Total/5 {
		t.Fatalf("deposit only, 20%%: %+v", tot)
	}
	if tot := plan(&orders.PrepaySettings{Mode: "choice", DepositRule: "fixed", DepositValue: 10000}, "deposit"); tot.Plan != "deposit" || tot.PayNow != 10000 {
		t.Fatalf("choice, deposit picked: %+v", tot)
	}
	if tot := plan(&orders.PrepaySettings{Mode: "choice", DepositRule: "shipping", DepositMinOrder: 200000}, "deposit"); tot.Plan != "wallet" {
		t.Fatalf("choice below the deposit minimum: %+v", tot)
	}
}

// An order keeps the percent of a code only when it took something off.
func TestPriceKeepsCodePercent(t *testing.T) {
	ten := &discounts.Discount{Code: "TEN", Type: "percent", Value: 1000, Active: true}
	for products, want := range map[money.Piasters]money.Piasters{400: 0, 40000: 1000} {
		if got, _ := Price(Input{Products: products, Discount: ten, Today: "2026-12-25"}); got.CodePercent != want {
			t.Errorf("%v: percent kept %v, want %v", products, got.CodePercent, want)
		}
	}
}
