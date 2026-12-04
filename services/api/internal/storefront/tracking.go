package storefront

import (
	"context"
	"errors"
	"strings"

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

// orderByNumber finds an order by its number. A phone, when given, must be the order's (main or
// extra), so a wrong pair answers "not found" as before.
func (s *Service) orderByNumber(ctx context.Context, tx pgx.Tx, tid uuid.UUID, number, phone string) (orders.OrderView, error) {
	var id string
	err := tx.QueryRow(ctx, `SELECT id::text FROM orders WHERE tenant_id = $1 AND order_number = $2`, tid, strings.ToUpper(strings.TrimSpace(number))).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return orders.OrderView{}, ErrNotFound
	}
	if err != nil {
		return orders.OrderView{}, err
	}
	v, err := s.orders.ViewInTx(ctx, tx, tid, id)
	if err != nil {
		return orders.OrderView{}, err
	}
	if want := customers.NormalizePhone(phone); want != "" && customers.NormalizePhone(v.CustomerPhone) != want && customers.NormalizePhone(v.CustomerAltPhone) != want {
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
		t = trackedOf(v, customers.NormalizePhone(phone) != "")
		if t.AwaitingTransfer && customers.NormalizePhone(phone) != "" {
			t.PayURL, err = orders.PayLinkInTx(ctx, tx, tid, v.ID)
		}
		return err
	})
	return t, err
}

// TrackPhone returns the newest orders of a phone (main or extra number), newest first.
func (s *Service) TrackPhone(ctx context.Context, tid uuid.UUID, phone string) ([]TrackedOrder, error) {
	p := customers.NormalizePhone(phone)
	if !customers.IsEgyptMobile(p) {
		return nil, ErrNotFound
	}
	out := []TrackedOrder{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id::text FROM orders WHERE tenant_id = $1
			AND (customer_phone_digits = $2 OR customer_alt_phone_digits = $2)
			ORDER BY created_at DESC LIMIT 20`, tid, p)
		if err != nil {
			return err
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		for _, id := range ids {
			v, err := s.orders.ViewInTx(ctx, tx, tid, id)
			if err != nil {
				return err
			}
			out = append(out, trackedOf(v, true))
		}
		return nil
	})
	if err == nil && len(out) == 0 {
		return nil, ErrNotFound
	}
	return out, err
}

// SubmitTransferReference records the transaction number the customer gave for their transfer;
// matching then runs at once (the same path as the dashboard and the payment page).
func (s *Service) SubmitTransferReference(ctx context.Context, tid uuid.UUID, number, phone, reference, senderPhone string) error {
	var id string
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		v, err := s.orderByNumber(ctx, tx, tid, number, phone)
		id = v.ID
		return err
	})
	if err != nil {
		return err
	}
	_, err = s.orders.SubmitTransferReference(ctx, tid, id, reference, senderPhone)
	return err
}
