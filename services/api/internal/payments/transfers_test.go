package payments

import (
	"testing"
	"time"

	"koko/services/api/internal/orders"
)

func TestAutoMatchAndExpiry(t *testing.T) {
	now := time.Now().UTC()

	// Order 1: right ref, wrong amount -> must NOT match
	o1 := orders.WithDerived(orders.FullOrder{
		ID: "o1", OrderNumber: "#ORD-1", DeliveryStatus: "new", Total: 400, PaymentMethod: "online", PaymentPlan: "wallet",
		Transfer: &orders.TransferCheck{State: "awaiting", Amount: 400, Channel: "instapay", Deadline: now.Add(10 * time.Minute).Format(time.RFC3339)},
	})
	SubmitTransferReference(&o1, "IP-90210", now)

	// Order 2: right ref, exact amount -> must match
	o2 := orders.WithDerived(orders.FullOrder{
		ID: "o2", OrderNumber: "#ORD-2", DeliveryStatus: "new", Total: 450, PaymentMethod: "online", PaymentPlan: "wallet",
		Transfer: &orders.TransferCheck{State: "checking", Amount: 450, Channel: "vodafone_cash", Reference: "VF-77120", Deadline: now.Add(10 * time.Minute).Format(time.RFC3339)},
	})

	incoming := []*IncomingTransfer{
		{ID: "in1", Channel: "instapay", Amount: 380, Reference: "IP-90210"},
		{ID: "in2", Channel: "vodafone_cash", Amount: 450, Reference: "VF-77120"},
	}

	matched := AutoMatchTransfers([]*orders.FullOrder{&o1, &o2}, incoming, now)
	if len(matched) != 1 || matched[0] != "o2" {
		t.Fatalf("expected only o2 matched, got %v", matched)
	}
	if o1.Transfer.State != "checking" {
		t.Fatalf("o1 should remain checking, got %s", o1.Transfer.State)
	}
	if o2.PaymentStatus != "paid" {
		t.Fatalf("o2 should be paid, got %s", o2.PaymentStatus)
	}

	// Expiry test
	expired := ExpireTransfers([]*orders.FullOrder{&o1}, now.Add(15*time.Minute))
	if len(expired) != 1 || o1.StatusView != "payment_failed" {
		t.Fatalf("expected o1 payment_failed after deadline, got %s", o1.StatusView)
	}
}
