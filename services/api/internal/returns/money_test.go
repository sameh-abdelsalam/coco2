package returns

import (
	"testing"

	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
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
	// A cheaper piece with a share above the difference: the replacement order collects the share
	// less the difference (its total less the returned pieces' credit), the price difference once.
	in.Apps = []integrations.Integration{{ID: "own", Kind: "shipping", Name: "مناديب المتجر", Installed: true, Enabled: true,
		Settings: integrations.IntegrationSettings{Rates: map[string]integrations.GovernorateRate{"القاهرة": {Ships: true,
			ShippingPrices: integrations.ShippingPrices{Price: amount(30000), ExchangePrice: amount(30000)}}},
			Policies: &integrations.ShippingPolicies{Exchange: integrations.CostPolicy{Rule: "customer_half"}}}}}
	in.Replacements = []orders.ReplacementItem{{Name: "حزام", Quantity: 1, UnitPrice: 27000}}
	m = computeMoney(in)
	if m.Difference != -1000 || m.CustomerShare != 15000 || m.ExchangeDue != 14000 || m.Paid != 1000 || m.Balance != -14000 || m.MoneyStatus != "none" {
		t.Fatalf("cheaper exchange with a share: %+v", m)
	}

	// A typed cost keeps the policy's rule: the customer's part follows the cost the merchant
	// typed, never the carrier's suggested price (before, the share stayed at the suggestion, so
	// the customer could pay more than the trip costs).
	in = base
	in.Type = "refusal"
	in.Choices = MoneyChoices{ShippingCost: amount(3000)}
	if m := computeMoney(in); m.ShippingCost != 3000 || m.CustomerShare != 3000 || m.Payer != "customer" {
		t.Fatalf("typed cost keeps the policy: %+v", m)
	}
	// A fixed policy above the cost: the customer never pays more than the trip itself.
	in.Type = "exchange"
	in.Apps = couriers(nil)
	in.Apps[0].Settings.Policies.Exchange = integrations.CostPolicy{Rule: "customer_fixed", FixedAmount: 2000}
	in.Choices = MoneyChoices{ShippingCost: amount(1500)}
	if m := computeMoney(in); m.CustomerShare != 1500 || m.Payer != "customer" {
		t.Fatalf("fixed share above the cost: %+v", m)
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
	if cost, _, name, _ := suggestShipping(in); cost != 4500 || name != "مناديب المتجر" {
		t.Fatalf("no carrier: %v %s", cost, name)
	}
	in.Carrier = "co_b"
	// The company stopped serving Cairo, but it carried this order: its own price, not the couriers'.
	if cost, _, name, _ := suggestShipping(in); cost != 7000 || name != "شركة ب" {
		t.Fatalf("carrier b: %v %s", cost, name)
	}
}

// The pieces' money must fit, and an exchange's replacements pair one to one with them.
func TestPiecesError(t *testing.T) {
	good := []ReturnItem{{Name: "قميص", Quantity: 1, UnitPrice: 28000, Condition: "good"}}
	if why := piecesError("return", good, nil); why != "" {
		t.Fatalf("good pieces: %q", why)
	}
	if why := piecesError("return", []ReturnItem{{Quantity: 1, UnitPrice: -1}}, nil); why == "" {
		t.Fatal("a negative price must be refused")
	}
	if why := piecesError("return", []ReturnItem{{Quantity: 2, UnitPrice: 9e18}}, nil); why == "" {
		t.Fatal("a wrapped value must be refused")
	}
	repl := []orders.ReplacementItem{{Name: "بنطلون", Quantity: 1, UnitPrice: 40000}}
	if why := piecesError("exchange", good, repl); why != "" {
		t.Fatalf("paired replacements: %q", why)
	}
	if why := piecesError("exchange", good, []orders.ReplacementItem{{Quantity: 0, UnitPrice: 100}}); why == "" {
		t.Fatal("a replacement without quantity must be refused")
	}
	if why := piecesError("exchange", good, append(repl, orders.ReplacementItem{Quantity: 1, UnitPrice: 100})); why != "اختر القطعة البديلة لكل قطعة." {
		t.Fatalf("unpaired replacements: %q", why)
	}
	if why := piecesError("exchange", good, []orders.ReplacementItem{{Quantity: 4e15, UnitPrice: 9e18}}); why == "" {
		t.Fatal("a wrapped replacement value must be refused")
	}
}

// The inspection list replaces the case's pieces, so it is checked like the register window's.
func TestReceiveError(t *testing.T) {
	registered := []ReturnItem{{Name: "قميص", Quantity: 1, Condition: "good"}}
	if why := receiveError([]ReturnItem{{Name: "قميص", Quantity: 1, Condition: "damaged"}}, registered); why != "" {
		t.Fatalf("good list: %q", why)
	}
	if why := receiveError([]ReturnItem{{Name: "قميص", Quantity: 0, Condition: "good"}}, registered); why == "" {
		t.Fatal("a quantity below one must be refused")
	}
	if why := receiveError([]ReturnItem{{Name: "قميص", Quantity: 1, Condition: "lost"}}, registered); why == "" {
		t.Fatal("an unknown condition must be refused")
	}
	// Inspection cannot invent pieces: another product, or the same one twice over.
	if why := receiveError([]ReturnItem{{Name: "هاتف", Quantity: 100, Condition: "good"}}, registered); why == "" {
		t.Fatal("pieces outside the case must be refused")
	}
	if why := receiveError([]ReturnItem{{Name: "قميص", Quantity: 1, Condition: "good"}, {Name: "قميص", Quantity: 1, Condition: "good"}}, registered); why == "" {
		t.Fatal("duplicate inspection lines beyond the case must be refused")
	}
	if why := piecesError("exchange", registered, []orders.ReplacementItem{{Name: "قميص", Quantity: 2, UnitPrice: 100}}); why == "" {
		t.Fatal("a replacement quantity unlike the returned one must be refused")
	}
}

// A negative share or a share above a free trip must never inflate what the customer is owed,
// and a closed case with money pending still waits for the merchant.
func TestCaseMoneyNeverNegativeShare(t *testing.T) {
	c := ReturnCase{Type: "return", Status: "awaiting", FaultBy: "customer",
		Items: []ReturnItem{{Name: "قميص", Quantity: 1, Condition: "good"}}, ShippingCost: 0, CustomerShare: 5000}
	if c.validate(false, 0)["share"] == "" {
		t.Fatal("a share above the shipping cost must be refused on edit")
	}
	c.ShippingCost, c.CustomerShare = -100, -5000
	if c.validate(false, 0)["share"] == "" {
		t.Fatal("negative shipping amounts must be refused on edit")
	}
	in := moneyInput{Type: "return", FaultBy: "customer", Governorate: "القاهرة",
		Items:   []ReturnItem{{Name: "قميص", Quantity: 1, UnitPrice: 28000, Condition: "good"}},
		Choices: MoneyChoices{Payer: "fixed", FixedShare: 5000, ShippingCost: amount(0)}}
	if m := computeMoney(in); m.CustomerShare != 0 {
		t.Fatalf("fixed share on a free trip = %d", m.CustomerShare)
	}
	if AttentionReason(ReturnCase{Status: "closed", MoneyStatus: "refund_pending"}) == "" {
		t.Fatal("a closed case owing the customer must stay in attention")
	}
}

// Two cases of one order never promise more than the customer paid: what an earlier open case
// already owes comes off what the next case can claim.
func TestComputeMoneyPromised(t *testing.T) {
	shirt := []ReturnItem{{Name: "قميص", Quantity: 1, UnitPrice: 60000, Condition: "good"}}
	in := moneyInput{Type: "return", FaultBy: "store", Governorate: "القاهرة", Items: shirt,
		Apps: couriers(nil), OrderNet: 100000, Promised: 60000, HasOrder: true}
	if m := computeMoney(in); m.PaidDefault != 40000 || m.Paid != 40000 {
		t.Fatalf("second case claims only the rest: %+v", m)
	}
	in.Promised = 100000
	if m := computeMoney(in); m.Paid != 0 || m.Balance > 0 {
		t.Fatalf("nothing left to promise: %+v", m)
	}
}
