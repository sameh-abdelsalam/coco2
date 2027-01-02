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
		Settings: integrations.IntegrationSettings{ExtraFee: 500, Accounts: []string{"01012345678"}, Prepay: p}}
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
	in.Payment = walletWith(&orders.PrepaySettings{Deposit: orders.PrepayOption{On: true}, DepositRule: "fixed"})
	if _, p := Price(in); !p.DepositMissing {
		t.Fatal("a zero deposit must be a problem")
	}
	// The dashboard's merchant may take a deposit even where the store asks the whole amount.
	in.Payment = walletWith(&orders.PrepaySettings{Full: orders.PrepayOption{On: true}})
	if tot, _ := Price(in); tot.Plan != "deposit" {
		t.Fatalf("dashboard deposit on a full-only method: %+v", tot)
	}
}

// In the store the customer gets what the merchant offers, each option with its own reward (owner,
// 2027-01-02). Products 500, shipping 60, no cash fee.
func TestPayOptions(t *testing.T) {
	on := func(percent float64, amount money.Piasters, free bool) orders.PrepayOption {
		return orders.PrepayOption{On: true, DiscountPercent: percent, DiscountAmount: amount, FreeShipping: free}
	}
	base := Input{Products: 50000, Carrier: cairoCarrier(6000, nil), COD: codApp(0), Governorate: "القاهرة", Today: "2027-01-02", StoreRules: true}
	order := func(p orders.PrepaySettings, asked string) (Totals, []PayOption) {
		t.Helper()
		in := base
		in.Payment, in.Plan = walletWith(&p), asked
		in.Payment.Settings.ExtraFee = 0
		tot, _ := Price(in)
		return tot, Options(in)
	}
	all := orders.PrepaySettings{Full: on(5, 0, true), Shipping: on(0, 2000, false), Deposit: on(0, 0, true), DepositRule: "fixed", DepositValue: 10000, DefaultChoice: "shipping"}
	for _, c := range []struct {
		asked, plan, choice string
		now, later          money.Piasters
	}{
		{"wallet", "wallet", "wallet", 47500, 0},
		{"shipping", "deposit", "shipping", 6000, 48000},
		{"deposit", "deposit", "deposit", 10000, 40000},
		{"", "deposit", "shipping", 6000, 48000}, // the merchant's first choice
	} {
		tot, opts := order(all, c.asked)
		if tot.Plan != c.plan || tot.Choice != c.choice || tot.PayNow != c.now || tot.PayOnDelivery != c.later || len(opts) != 3 {
			t.Errorf("asked %q: %+v, options %+v", c.asked, tot, opts)
		}
	}
	if _, opts := order(all, ""); opts[0] != (PayOption{ID: "wallet", PayNow: 47500, Discount: 2500, FreeShipping: true}) {
		t.Errorf("the whole order: %+v", opts[0])
	}
	// 20% of 560, no reward.
	if tot, _ := order(orders.PrepaySettings{Deposit: on(0, 0, false), DepositRule: "percent", DepositPercent: 20}, "wallet"); tot.Choice != "deposit" || tot.PayNow != 11200 || tot.PayOnDelivery != 44800 {
		t.Errorf("deposit only: %+v", tot)
	}
	// Below the minimum, or with nothing to pay ahead, a part is not offered.
	small := all
	small.PartMinOrder = 60000
	if tot, opts := order(small, "deposit"); tot.Choice != "wallet" || len(opts) != 1 {
		t.Errorf("below the minimum: %+v %+v", tot, opts)
	}
	base.Carrier = cairoCarrier(6000, ptr(40000)) // free from 400
	if tot, opts := order(all, "shipping"); tot.Choice == "shipping" || len(opts) != 2 {
		t.Errorf("shipping already free: %+v %+v", tot, opts)
	}
	if tot, opts := order(orders.PrepaySettings{Shipping: on(0, 0, false)}, "shipping"); tot.Choice != "wallet" || len(opts) != 1 {
		t.Errorf("only shipping offered and it is free: %+v %+v", tot, opts)
	}
	// A reward never takes more than the products.
	base.Discount = &discounts.Discount{Code: "HALF", Type: "percent", Value: 5000, Active: true}
	if tot, _ := order(orders.PrepaySettings{Full: on(0, 99900, false)}, "wallet"); tot.Total != 0 || tot.PrepaidDiscount != 25000 {
		t.Errorf("a reward over the price: %+v", tot)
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
