package ads

import "testing"

// A signal whose event is off must not be recorded (it would be consumed for ever); the same
// order queues it once the merchant turns the switch on.
func TestWantedSignalsSkipSwitchedOffEvents(t *testing.T) {
	o := orderRow{status: "delivered", plan: "wallet", paymentStatus: "paid"}
	off := Config{PurchaseAt: "confirmed"}
	if got := wantedSignals(o, off); len(got) != 1 || len(got["confirmed"]) != 1 {
		t.Fatalf("off: %v", got)
	}
	on := Config{PurchaseAt: "delivered", ConfirmedOrders: true, DeliveredOrders: true, OnlinePaidOrders: true}
	got := wantedSignals(o, on)
	if len(got["confirmed"]) != 1 || len(got["delivered"]) != 2 || len(got["paid"]) != 1 {
		t.Fatalf("on: %v", got)
	}
	failed := orderRow{status: "delivery_refused"}
	if got := wantedSignals(failed, Config{PurchaseAt: "ordered"}); len(got["refund"]) != 1 || len(got["placed"]) != 1 {
		t.Fatalf("failed: %v", got)
	}
}
