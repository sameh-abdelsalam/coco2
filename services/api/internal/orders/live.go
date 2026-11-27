package orders

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/events"
)

// Live events for the dashboard (GET /api/v1/events), sent when the order's transaction commits.

// LiveOrder is what an order event carries: enough to show a notification and refresh the row.
type LiveOrder struct {
	OrderID             string `json:"orderId"`
	OrderNumber         string `json:"orderNumber"`
	CustomerName        string `json:"customerName,omitempty"`
	StatusView          string `json:"statusView,omitempty"`
	DeliveryStatusLabel string `json:"deliveryStatusLabel,omitempty"`
	PaymentStatus       string `json:"paymentStatus,omitempty"`
	NeedsActionReason   string `json:"needsActionReason,omitempty"`
	Text                string `json:"text,omitempty"` // the newest activity line
}

// announce sends order.created, order.updated or order.deleted for one order.
func announce(ctx context.Context, tx pgx.Tx, tid uuid.UUID, event string, o FullOrder, d derivedRow, text string) error {
	return events.Notify(ctx, tx, tid, event, LiveOrder{
		OrderID: o.ID, OrderNumber: o.OrderNumber, CustomerName: o.CustomerName, StatusView: d.StatusView,
		DeliveryStatusLabel: StatusViewLabels[d.StatusView], PaymentStatus: d.PaymentStatus,
		NeedsActionReason: d.NeedsActionReason, Text: text,
	})
}
