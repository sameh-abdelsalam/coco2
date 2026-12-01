package returns

import (
	"testing"

	"koko/services/api/internal/integrations"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/money"
)

func amount(v money.Piasters) *money.Piasters { return &v }

// The store's couriers: return 45, exchange 60 in Cairo; the customer pays a refusal, half a
// return, a fixed 20 of an exchange; a store fault on a return is the store's by default.
func couriers(storeFault *integrations.CostPolicy) []integrations.Integration {
	return []integrations.Integration{{ID: "own", Kind: "shipping", Name: "مناديب المتجر", Installed: true, Enabled: true,
		Settings: integrations.IntegrationSettings{IsDefault: true,
			Rates: map[string]integrations.GovernorateRate{"القاهرة": {Ships: true, ShippingPrices: integrations.ShippingPrices{
				Price: amount(6000), ReturnPrice: amount(4500), ExchangePrice: amount(6000)}}},
			Policies: &integrations.ShippingPolicies{
				Refusal:    integrations.CostPolicy{Rule: "customer_full"},
				Returns:    integrations.CostPolicy{Rule: "customer_half"},
				Exchange:   integrations.CostPolicy{Rule: "customer_fixed", FixedAmount: 2000},
				StoreFault: storeFault,
			}}}}
}

func TestComputeMoney(t *testing.T) {
	shirt := []ReturnItem{{Name: "قميص", Quantity: 1, UnitPrice: 28000, Condition: "good"}}
	base := moneyInput{FaultBy: "customer", Governorate: "القاهرة", Items: shirt, Apps: couriers(nil)}

	// A cash refusal: nothing paid, the customer owes the return trip by the policy.
	in := base
	in.Type = "refusal"
	m := computeMoney(in)
	if m.ShippingCost != 4500 || m.CustomerShare != 4500 || m.Paid != 0 || m.Balance != -4500 || m.MoneyStatus != "collect_pending" || m.Payer != "customer" || m.MethodName != "مناديب المتجر" {
		t.Fatalf("cash refusal: %+v", m)
	}

	// A refusal paid 100 in advance: deduct the trip, keep it all, or refund it all.
	in.OrderNet = 10000
	if m := computeMoney(in); m.Paid != 10000 || m.Balance != 5500 || m.MoneyStatus != "refund_pending" {
		t.Fatalf("deduct: %+v", m)
	}
	in.Choices.DepositChoice = "keep"
	if m := computeMoney(in); m.CustomerShare != 10000 || m.Balance != 0 || m.MoneyStatus != "none" {
		t.Fatalf("keep: %+v", m)
	}
	in.Choices.DepositChoice = "refund_all"
	if m := computeMoney(in); m.CustomerShare != 0 || m.Balance != 10000 {
		t.Fatalf("refund all: %+v", m)
	}

	// A return after cash on delivery: paid the piece (never more than the order's ledger), half the trip
	// rounded to whole pounds (45 / 2 = 23).
	in = base
	in.Type, in.OrderNet = "return", 56000
	m = computeMoney(in)
	if m.PaidDefault != 28000 || m.CustomerShare != 2300 || m.Balance != 25700 || m.Payer != "half" {
		t.Fatalf("return: %+v", m)
	}
	in.OrderNet = 15000
	if m := computeMoney(in); m.Paid != 15000 {
		t.Fatalf("paid is capped by the ledger: %+v", m)
	}

	// The merchant may lower what the customer paid, never raise it; a typed cost and payer win.
	in.OrderNet = 56000
	in.Choices = MoneyChoices{PaidOverride: amount(99999999), ShippingCost: amount(3000), Payer: "store"}
	if m := computeMoney(in); m.Paid != 28000 || m.ShippingCost != 3000 || m.CustomerShare != 0 {
		t.Fatalf("raise refused: %+v", m)
	}
	in.Choices.PaidOverride = amount(20000)
	if m := computeMoney(in); m.Paid != 20000 || m.Balance != 20000 {
		t.Fatalf("lowered: %+v", m)
	}

	// A surcharge counts only with a piece the customer damaged.
	in.Choices = MoneyChoices{Surcharge: 5000}
	if m := computeMoney(in); m.Surcharge != 0 {
		t.Fatalf("surcharge on good pieces: %+v", m)
	}
	in.Items = []ReturnItem{{Name: "قميص", Quantity: 1, UnitPrice: 28000, Condition: "customer_damaged"}}
	if m := computeMoney(in); m.Surcharge != 5000 || m.Balance != 28000-2300-5000 {
		t.Fatalf("surcharge: %+v", m)
	}

	// A store fault on a return: the store pays, unless the merchant set a store-fault rule.
	in = base
	in.Type, in.FaultBy, in.OrderNet = "return", "store", 56000
	if m := computeMoney(in); m.CustomerShare != 0 || m.Payer != "store" {
		t.Fatalf("store fault: %+v", m)
	}
	in.Apps = couriers(&integrations.CostPolicy{Rule: "customer_full"})
	if m := computeMoney(in); m.CustomerShare != 4500 {
		t.Fatalf("store-fault rule: %+v", m)
	}

	// An exchange for a dearer piece: the replacement order collects the difference and the share.
	in = base
	in.Type = "exchange"
	in.Replacements = []orders.ReplacementItem{{Name: "بنطلون", Quantity: 1, UnitPrice: 40000}}
	m = computeMoney(in)
	if m.Difference != 12000 || m.ShippingCost != 6000 || m.CustomerShare != 2000 || m.ExchangeDue != 14000 || m.Paid != 0 || m.MoneyStatus != "none" {
		t.Fatalf("dearer exchange: %+v", m)
	}
	// A cheaper piece: the store owes the difference less the share.
	in.Replacements = []orders.ReplacementItem{{Name: "حزام", Quantity: 1, UnitPrice: 18000}}
	m = computeMoney(in)
	if m.Difference != -10000 || m.Paid != 10000 || m.Balance != 8000 || m.ExchangeDue != 0 || m.MoneyStatus != "refund_pending" {
		t.Fatalf("cheaper exchange: %+v", m)
	}

	// No shipping method serves the governorate: no suggested cost.
	in = base
	in.Type, in.Governorate = "return", "أسوان"
	in.Apps = nil
	if m := computeMoney(in); m.SuggestedCost != 0 || m.ShippingCost != 0 || m.MethodName != "" {
		t.Fatalf("no method: %+v", m)
	}
}

// The return trip is priced by the company that carried the order, not by the method serving the
// governorate today (2026-12-02 review); without a carrier app the serving method is used.
func TestReturnTripPricedByTheOrdersCarrier(t *testing.T) {
	apps := couriers(nil)
	apps = append(apps, integrations.Integration{ID: "co_b", Kind: "shipping", Name: "شركة ب", Installed: true,
		Settings: integrations.IntegrationSettings{Rates: map[string]integrations.GovernorateRate{"القاهرة": {Ships: false,
			ShippingPrices: integrations.ShippingPrices{ReturnPrice: amount(7000)}}}}})
	in := moneyInput{Type: "return", FaultBy: "customer", Governorate: "القاهرة", Apps: apps}
	if cost, _, name := suggestShipping(in); cost != 4500 || name != "مناديب المتجر" {
		t.Fatalf("no carrier: %v %s", cost, name)
	}
	in.Carrier = "co_b"
	// The company stopped serving Cairo, but it carried this order: its own price, not the couriers'.
	if cost, _, name := suggestShipping(in); cost != 7000 || name != "شركة ب" {
		t.Fatalf("carrier b: %v %s", cost, name)
	}
}
