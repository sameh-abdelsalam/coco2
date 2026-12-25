package orders

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/webhooks"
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

// WebhookOrder is what an order webhook carries (storefront plan S6).
type WebhookOrder struct {
	ID             string         `json:"id"`
	Number         string         `json:"number"`
	Channel        string         `json:"channel"`
	DeliveryStatus string         `json:"deliveryStatus"`
	StatusView     string         `json:"status"`
	StatusLabel    string         `json:"statusLabel"`
	PaymentStatus  string         `json:"paymentStatus"`
	Total          money.Piasters `json:"total"`
	PaidAmount     money.Piasters `json:"paidAmount"`
	Customer       struct {
		Name        string `json:"name"`
		Phone       string `json:"phone"`
		Governorate string `json:"governorate,omitempty"`
	} `json:"customer"`
	Items []OrderItem `json:"items"`
}

// webhookOrder builds the payload of an order event.
func webhookOrder(o FullOrder, d derivedRow) WebhookOrder {
	w := WebhookOrder{ID: o.ID, Number: o.OrderNumber, Channel: o.Channel, DeliveryStatus: o.DeliveryStatus, StatusView: d.StatusView,
		StatusLabel: StatusViewLabels[d.StatusView], PaymentStatus: d.PaymentStatus, Total: o.Total, PaidAmount: d.PaidAmount, Items: o.Items}
	if w.Items == nil {
		w.Items = []OrderItem{}
	}
	w.Customer.Name, w.Customer.Phone, w.Customer.Governorate = o.CustomerName, o.CustomerPhone, o.CustomerGovernorate
	return w
}

// queueWebhooks queues the store's webhooks for what this step changed: a new order, a new
// delivery status, a payment that became complete.
func queueWebhooks(ctx context.Context, tx pgx.Tx, tid uuid.UUID, before, after FullOrder, d derivedRow, created bool) error {
	// A held order is new to the store's systems only once it is released; a fake one never is.
	unseen := func(o FullOrder) bool { return o.Review != nil && o.Review.State != reviewReleased }
	if unseen(after) {
		return nil
	}
	data := webhookOrder(after, d)
	if created || unseen(before) {
		return webhooks.EnqueueInTx(ctx, tx, tid, webhooks.OrderCreated, data)
	}
	if after.DeliveryStatus != before.DeliveryStatus {
		if err := webhooks.EnqueueInTx(ctx, tx, tid, webhooks.OrderStatusChanged, data); err != nil {
			return err
		}
	}
	if d.PaymentStatus == "paid" && before.PaymentStatus != "paid" {
		return webhooks.EnqueueInTx(ctx, tx, tid, webhooks.PaymentConfirmed, data)
	}
	return nil
}
