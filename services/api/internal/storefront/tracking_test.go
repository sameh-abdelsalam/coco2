package storefront

import (
	"testing"

	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
)

// 960 with 60 transferred first: 900 is left at the door before and after the transfer arrives; a cancelled
// order asks for nothing, and a delivered one has nothing left.
func TestTrackedOrderMoney(t *testing.T) {
	view := func(status, transfer string, due, missing int64) TrackedOrder {
		var v orders.OrderView
		v.DeliveryStatus, v.Total = status, 96000
		v.Transfer = &orders.TransferCheck{State: transfer}
		v.MoneySummary = orders.MoneySummaryResult{DueOnDelivery: money.Piasters(due), PrepaidMissing: money.Piasters(missing)}
		return trackedOf(v, false)
	}
	if got := view("new", "awaiting", 96000, 6000); got.PayOnDelivery != 90000 || got.PayNow != 6000 || !got.AwaitingTransfer {
		t.Errorf("waiting for the transfer: %+v", got)
	}
	if got := view("confirmed", "matched", 90000, 0); got.PayOnDelivery != 90000 || got.TransferState != "paid" {
		t.Errorf("transfer arrived: %+v", got)
	}
	if got := view("cancelled_before_ship", "awaiting", 96000, 6000); got.PayOnDelivery != 0 || got.AwaitingTransfer || got.TransferState != "" {
		t.Errorf("cancelled: %+v", got)
	}
	if got := view("delivered", "matched", 0, 0); got.PayOnDelivery != 0 {
		t.Errorf("delivered: %+v", got)
	}
}
