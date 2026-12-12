package orders

import "testing"

// Refunded money is owed again: a wallet order paid, cancelled and refunded shows the whole
// amount missing and due, so reopening it can never ship it for free.
func TestRefundedMoneyIsOwedAgain(t *testing.T) {
	o := FullOrder{DeliveryStatus: "new", PaymentPlan: "wallet", Total: 42000,
		Transfer: &TransferCheck{State: "awaiting", Amount: 42000},
		Ledger: []MoneyEntry{
			{Kind: "transfer", Amount: 42000, Reference: "IP-1"},
			{Kind: "refund", Amount: 42000, Reference: "IP-R1"},
		}}
	m := MoneySummary(o)
	if m.PrepaidMissing != 42000 || m.DueOnDelivery != 42000 || m.Net != 0 {
		t.Fatalf("after a full refund: %+v", m)
	}
	if why := CheckAction(o, "confirm", RuleContext{}); why == "" {
		t.Fatal("confirm must stay blocked until the customer pays again")
	}
}

// A partial refund on a delivered order does not make it "refunded": the rest was collected.
func TestPartialRefundKeepsPaidStatus(t *testing.T) {
	o := FullOrder{DeliveryStatus: "delivered", PaymentPlan: "cod", Total: 100000,
		Ledger: []MoneyEntry{
			{Kind: "cod_collected", Amount: 100000},
			{Kind: "refund", Amount: 5000},
		}}
	if got := DerivePaymentStatus(o); got == "refunded" {
		t.Fatalf("a 50 EGP refund on a collected 1000 EGP order: %s", got)
	}
	o.DeliveryStatus = "full_return"
	if got := DerivePaymentStatus(o); got != "refunded" {
		t.Fatalf("a settled full return: %s", got)
	}
}
