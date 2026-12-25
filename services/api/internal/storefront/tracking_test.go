package storefront

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
)

// A transfer reference without the order's phone is refused before any lookup.
func TestSubmitTransferReferenceNeedsPhone(t *testing.T) {
	s := &Service{}
	if err := s.SubmitTransferReference(context.Background(), uuid.New(), "OR-1001", "", "123456", "01012345678"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}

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
