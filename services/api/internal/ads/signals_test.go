package ads

import (
	"testing"
	"time"
)

// A signal whose event is off must not be recorded (it would be consumed for ever); the same
// order queues it once the merchant turns the switch on.
func TestWantedSignalsSkipSwitchedOffEvents(t *testing.T) {
	now := time.Now()
	o := orderRow{createdAt: now.Add(-20 * 24 * time.Hour), status: "delivered", plan: "wallet", paymentStatus: "paid"}
	off := Config{PurchaseAt: "confirmed"}
	if got := wantedSignals(o, off, now); len(got) != 1 || len(got["confirmed"]) != 1 {
		t.Fatalf("off: %v", got)
	}
	on := Config{PurchaseAt: "delivered", ConfirmedOrders: true, DeliveredOrders: true, OnlinePaidOrders: true}
	got := wantedSignals(o, on, now)
	if len(got["confirmed"]) != 1 || len(got["delivered"]) != 2 || len(got["paid"]) != 1 {
		t.Fatalf("on: %v", got)
	}
	failed := orderRow{createdAt: now, status: "delivery_refused"}
	if got := wantedSignals(failed, Config{PurchaseAt: "ordered"}, now); len(got["refund"]) != 1 || len(got["placed"]) != 1 {
		t.Fatalf("failed: %v", got)
	}
	// An order of three weeks ago that is delivered now sends its delivery, never a late «ordered» purchase.
	if got := wantedSignals(o, Config{PurchaseAt: "ordered", DeliveredOrders: true}, now); len(got["placed"]) != 0 || len(got["delivered"]) != 1 {
		t.Fatalf("old: %v", got)
	}
}
