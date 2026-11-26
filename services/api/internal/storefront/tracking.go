package storefront

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/customers"
	"koko/services/api/internal/db"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/money"
)

// The order's state in the customer's words (the store shows it on "track my order"); internal
// statuses such as who confirmed or why an order needs action stay in the dashboard.
var customerStatus = map[string]string{
	"new":                   "تم استلام الطلب",
	"confirmed":             "تم تأكيد الطلب",
	"processing":            "جارٍ تجهيز الطلب",
	"shipped":               "الطلب مع شركة الشحن",
	"delivered":             "تم تسليم الطلب",
	"cancelled_before_ship": "تم إلغاء الطلب",
	"delivery_refused":      "تم رفض استلام الطلب",
	"partial_return":        "تم إرجاع جزء من الطلب",
	"full_return":           "تم إرجاع الطلب",
	"exchanged":             "تم استبدال الطلب",
	"lost":                  "تتم متابعة الشحنة مع شركة الشحن",
}

// TrackedItem is a line of a tracked order.
type TrackedItem struct {
	Name      string         `json:"name"`
	Variant   string         `json:"variant,omitempty"`
	Quantity  int            `json:"quantity"`
	UnitPrice money.Piasters `json:"unitPrice"`
	Image     string         `json:"image,omitempty"`
}

// TrackedOrder is what the customer sees of an order.
type TrackedOrder struct {
	OrderNumber    string         `json:"orderNumber"`
	Date           string         `json:"date"`
	Status         string         `json:"status"`
	StatusLabel    string         `json:"statusLabel"`
	Items          []TrackedItem  `json:"items"`
	Total          money.Piasters `json:"total"`
	Payment        string         `json:"payment"`
	TrackingNumber string         `json:"trackingNumber,omitempty"`
	// AwaitingTransfer: the customer still has to transfer PayNow (then send its reference).
	AwaitingTransfer bool           `json:"awaitingTransfer"`
	PayNow           money.Piasters `json:"payNow,omitempty"`
}

// orderForCustomer finds an order by number, only when the phone is the customer's (so a number
// alone never shows someone else's order).
func (s *Service) orderForCustomer(ctx context.Context, tx pgx.Tx, tid uuid.UUID, number, phone string) (orders.OrderView, error) {
	var id string
	err := tx.QueryRow(ctx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND order_number = $2`, tid, number).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return orders.OrderView{}, ErrNotFound
	}
	if err != nil {
		return orders.OrderView{}, err
	}
	v, err := s.orders.GetInTx(ctx, tx, tid, id)
	if err != nil {
		return orders.OrderView{}, err
	}
	want := customers.NormalizePhone(phone)
	if want == "" || (customers.NormalizePhone(v.CustomerPhone) != want && customers.NormalizePhone(v.CustomerAltPhone) != want) {
		return orders.OrderView{}, ErrNotFound
	}
	return v, nil
}

// TrackOrder returns an order for its customer.
func (s *Service) TrackOrder(ctx context.Context, tid uuid.UUID, number, phone string) (TrackedOrder, error) {
	var t TrackedOrder
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		v, err := s.orderForCustomer(ctx, tx, tid, number, phone)
		if err != nil {
			return err
		}
		t = TrackedOrder{OrderNumber: v.OrderNumber, Date: v.Date, Status: v.DeliveryStatus, StatusLabel: customerStatus[v.DeliveryStatus],
			Total: v.Total, Payment: v.PaymentChannel, Items: []TrackedItem{}}
		if v.TrackingNumber != "-" {
			t.TrackingNumber = v.TrackingNumber
		}
		for _, it := range v.Items {
			t.Items = append(t.Items, TrackedItem{Name: it.Name, Variant: it.Variant, Quantity: it.Quantity, UnitPrice: it.UnitPrice, Image: it.Image})
		}
		if v.Transfer != nil && (v.Transfer.State == "awaiting" || v.Transfer.State == "failed") {
			t.AwaitingTransfer, t.PayNow = true, v.Transfer.Amount
		}
		return nil
	})
	return t, err
}

// SubmitTransferReference records the transaction number the customer gave for their transfer;
// matching then runs at once (the same path as the dashboard and the payment page).
func (s *Service) SubmitTransferReference(ctx context.Context, tid uuid.UUID, number, phone, reference string) error {
	var id string
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		v, err := s.orderForCustomer(ctx, tx, tid, number, phone)
		id = v.ID
		return err
	})
	if err != nil {
		return err
	}
	_, err = s.orders.SubmitTransferReference(ctx, tid, id, reference)
	return err
}
