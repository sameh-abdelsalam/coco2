package orders

import (
	"testing"

	"coco/services/api/internal/customers"
)

// The screen never offers a step the engine refuses: a critical customer's confirmed order shows
// "process" blocked until a deposit is recorded (found by the e2e money walk, 2026-12-03).
func TestProcessBlockedForCriticalCustomerWithoutDeposit(t *testing.T) {
	process := func(o FullOrder) *AvailableAction {
		for _, a := range AvailableActions(o, RuleContext{}) {
			if a.ID == "process" {
				return &a
			}
		}
		return nil
	}
	o := FullOrder{DeliveryStatus: "confirmed", CustomerTier: customers.TierCritical, PaymentMethod: "cod"}
	a := process(o)
	if a == nil || a.Blocked == nil || *a.Blocked == "" {
		t.Fatalf("critical customer without a deposit: process must be offered blocked, got %+v", a)
	}

	o.Ledger = []MoneyEntry{{Kind: "transfer", Amount: 5000}}
	if a := process(o); a == nil || a.Blocked != nil {
		t.Fatalf("after a deposit: process must be open, got %+v", a)
	}

	o = FullOrder{DeliveryStatus: "confirmed", CustomerTier: "good", PaymentMethod: "cod"}
	if a := process(o); a == nil || a.Blocked != nil {
		t.Fatalf("a good customer: process must be open, got %+v", a)
	}
}
