package storefront

import (
	"context"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/db"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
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

// TrackedOrder is what the customer sees of an order: never the name or the address (owner,
// 2026-12-02), and the phone in full only when the customer searched by it.
type TrackedOrder struct {
	OrderNumber    string         `json:"orderNumber"`
	Date           string         `json:"date"`
	Status         string         `json:"status"`
	StatusLabel    string         `json:"statusLabel"`
	Items          []TrackedItem  `json:"items"`
	Total          money.Piasters `json:"total"`
	Payment        string         `json:"payment"`
	Phone          string         `json:"phone"`
	TrackingNumber string         `json:"trackingNumber,omitempty"`
	// AwaitingTransfer: the customer still has to transfer PayNow (then send its numbers).
	AwaitingTransfer bool           `json:"awaitingTransfer"`
	PayNow           money.Piasters `json:"payNow,omitempty"`
	// PayOnDelivery is what the courier will take at the door, while the order is still on its way.
	PayOnDelivery money.Piasters `json:"payOnDelivery,omitempty"`
	// TransferState is the transfer's step for the store's screens: awaiting (transfer and write the
	// numbers), checking (numbers written, the receipt is being matched), failed (time passed), paid.
	TransferState string `json:"transferState,omitempty"`
	TransferBy    string `json:"transferBy,omitempty"`
	// PayURL is the order's pay page, only to a customer who gave the order's phone.
	PayURL string `json:"payUrl,omitempty"`
}

// maskPhone keeps the first three and last three digits: 010****657.
func maskPhone(p string) string {
	d := customers.NormalizePhone(p)
	if len(d) < 7 {
		return ""
	}
	return d[:3] + strings.Repeat("*", len(d)-6) + d[len(d)-3:]
}

// trackedOf is what the customer sees of one order.
func trackedOf(v orders.OrderView, fullPhone bool) TrackedOrder {
	t := TrackedOrder{OrderNumber: v.OrderNumber, Date: v.Date, Status: v.DeliveryStatus, StatusLabel: customerStatus[v.DeliveryStatus],
		Total: v.Total, Payment: v.PaymentChannel, Items: []TrackedItem{}, Phone: maskPhone(v.CustomerPhone)}
	if fullPhone {
		t.Phone = customers.NormalizePhone(v.CustomerPhone)
	}
	if v.TrackingNumber != "-" {
		t.TrackingNumber = v.TrackingNumber
	}
	for _, it := range v.Items {
		t.Items = append(t.Items, TrackedItem{Name: it.Name, Variant: it.Variant, Quantity: it.Quantity, UnitPrice: it.UnitPrice, Image: it.Image})
	}
	switch v.DeliveryStatus {
	case "cancelled_before_ship": // a cancelled order asks for no money and promises none
		return t
	case "new", "confirmed", "processing", "shipped":
		t.PayOnDelivery = max(v.MoneySummary.DueOnDelivery-v.MoneySummary.PrepaidMissing, 0)
	}
	if tr := v.Transfer; tr != nil {
		t.TransferState, t.TransferBy = tr.State, tr.Deadline
		if tr.State == "matched" {
			t.TransferState = "paid"
		}
		if tr.State != "matched" {
			t.AwaitingTransfer, t.PayNow = true, v.MoneySummary.PrepaidMissing
		}
	}
	return t
}

func idOfNumber(ctx context.Context, tx pgx.Tx, tid uuid.UUID, number string) (id string, err error) {
	err = tx.QueryRow(ctx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND order_number = $2`, tid, strings.ToUpper(strings.TrimSpace(number))).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return id, err
}

func (s *Service) orderID(ctx context.Context, tid uuid.UUID, number string) (id string, err error) {
	err = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		id, err = idOfNumber(ctx, tx, tid, number)
		return err
	})
	return id, err
}

// orderByNumber finds an order by its number. A phone, when given, must be the order's (main or
// extra), so a wrong pair answers "not found" as before.
func (s *Service) orderByNumber(ctx context.Context, tx pgx.Tx, tid uuid.UUID, number, phone string) (orders.OrderView, error) {
	id, err := idOfNumber(ctx, tx, tid, number)
	if err != nil {
		return orders.OrderView{}, err
	}
	v, err := s.orders.ViewInTx(ctx, tx, tid, id)
	if err != nil {
		return orders.OrderView{}, err
	}
	if want := canonicalMobile(phone); want != "" && canonicalMobile(v.CustomerPhone) != want && canonicalMobile(v.CustomerAltPhone) != want {
		return orders.OrderView{}, ErrNotFound
	}
	return v, nil
}

// TrackOrder returns an order by its number (owner, 2026-12-02: the number alone is enough; the
// phone is shown masked unless the customer also gave it).
func (s *Service) TrackOrder(ctx context.Context, tid uuid.UUID, number, phone string) (TrackedOrder, error) {
	var t TrackedOrder
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		v, err := s.orderByNumber(ctx, tx, tid, number, phone)
		if err != nil {
			return err
		}
		t = trackedOf(v, canonicalMobile(phone) != "")
		if t.AwaitingTransfer && canonicalMobile(phone) != "" {
			t.PayURL, err = orders.PayLinkInTx(ctx, tx, tid, v.ID)
		}
		return err
	})
	return t, err
}

// SubmitTransferReference records the transaction number the customer gave for their transfer;
// matching then runs at once (the same path as the dashboard and the payment page).
func (s *Service) SubmitTransferReference(ctx context.Context, tid uuid.UUID, number, phone, reference, senderPhone string) error {
	// Unlike tracking, writing a transfer reference needs the order's own phone: the order
	// number alone is guessable, and a stranger's reference could block or fake the payment.
	if canonicalMobile(phone) == "" {
		return ErrNotFound
	}
	var id string
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		v, err := s.orderByNumber(ctx, tx, tid, number, phone)
		id = v.ID
		return err
	})
	if err != nil {
		return err
	}
	_, err = s.orders.SubmitTransferReference(ctx, tid, id, reference, canonicalMobile(senderPhone))
	return err
}
