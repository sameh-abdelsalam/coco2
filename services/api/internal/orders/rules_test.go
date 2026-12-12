package orders

import "testing"

// A transfer reminder is offered only while the order can still be paid for and sent: never for a
// cancelled, shipped, delivered or refused order, whose customer would pay for nothing.
func TestRemindTransferOnlyBeforeShipping(t *testing.T) {
	for _, status := range []string{"new", "confirmed", "processing", "shipped", "delivered",
		"cancelled_before_ship", "delivery_refused", "full_return", "exchanged", "lost"} {
		o := FullOrder{DeliveryStatus: status, PaymentPlan: "wallet", Total: 50000,
			Transfer: &TransferCheck{State: "failed", Amount: 50000}}
		want := status == "new" || status == "confirmed" || status == "processing"
		if got := CheckAction(o, "remind_transfer", RuleContext{}) == ""; got != want {
			t.Errorf("%s: remind offered %v, want %v", status, got, want)
		}
	}
}
