package orders

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/money"
)

// The customer's payment page (owner, 2026-11-26): each order that waits for a wallet transfer
// gets a secret link, sent on WhatsApp with the order and the reminders. The page shows the amount,
// the wallet numbers and the time left, takes the transaction number, and turns to "paid" once the
// koko Pay app on the merchant's phone reads the receipt and the API matches it.

// payBaseURL is where the page is served (PAY_URL, for example https://kokoorders.online/pay/).
var payBaseURL = ""

// SetPayURL sets the payment page address used in the links (empty: no links are sent).
func (s *Store) SetPayURL(base string) {
	if base != "" && !strings.HasSuffix(base, "/") {
		base += "/"
	}
	payBaseURL = base
}

// ErrPayLinkNotFound is returned for a link that does not exist (wrong, or its order was deleted).
var ErrPayLinkNotFound = errors.New("pay link not found")

func newPayToken(tid uuid.UUID) (string, error) {
	r := make([]byte, 18)
	if _, err := rand.Read(r); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(tid[:]) + base64.RawURLEncoding.EncodeToString(r), nil
}

// tenantOfToken reads the store id at the start of a token (22 characters).
func tenantOfToken(token string) (uuid.UUID, bool) {
	if len(token) < 30 {
		return uuid.Nil, false
	}
	b, err := base64.RawURLEncoding.DecodeString(token[:22])
	if err != nil || len(b) != 16 {
		return uuid.Nil, false
	}
	id, err := uuid.FromBytes(b)
	return id, err == nil
}

// payLink returns the order's payment page address, making its token the first time.
func payLink(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string) (string, error) {
	if payBaseURL == "" {
		return "", nil
	}
	var token string
	err := tx.QueryRow(ctx, `SELECT token FROM pay_links WHERE tenant_id = $1 AND order_id::text = $2`, tid, orderID).Scan(&token)
	if errors.Is(err, pgx.ErrNoRows) {
		if token, err = newPayToken(tid); err != nil {
			return "", err
		}
		_, err = tx.Exec(ctx, `INSERT INTO pay_links (tenant_id, order_id, token) VALUES ($1, $2::uuid, $3)`, tid, orderID, token)
	}
	if err != nil {
		return "", err
	}
	return payBaseURL + token, nil
}

// paymentLinkText is the WhatsApp message with the payment page, sent when the order is made.
func paymentLinkText(o FullOrder, missing, link string) string {
	return fmt.Sprintf("مرحبًا %s، تم تسجيل طلبك رقم %s.\nلإتمام الطلب حوّل %s، وتجد أرقام التحويل وتكتب رقم العملية من هنا:\n%s", o.CustomerName, o.OrderNumber, missing, link)
}

// sendPaymentLink sends the payment page on WhatsApp to a new order that waits for a transfer.
func sendPaymentLink(s *step) error {
	o := s.order
	if o.Transfer == nil || o.Transfer.State != "awaiting" || !s.rules.WhatsAppReady || !hasWhatsApp(o) {
		return nil
	}
	link, err := payLink(s.ctx, s.tx, s.tid, o.ID)
	if err != nil || link == "" {
		return err
	}
	if err := s.enqueue("payment_link", paymentLinkText(o, MoneySummary(o).PrepaidMissing.Format(), link)); err != nil {
		return err
	}
	s.note("message", "أُرسل للعميل رابط صفحة الدفع عبر واتساب")
	return nil
}

// PayInfo is what the payment page shows. It never includes the customer's details.
type PayInfo struct {
	OrderNumber string         `json:"orderNumber"`
	StoreName   string         `json:"storeName"`
	Amount      money.Piasters `json:"amount"`   // still to transfer
	Total       money.Piasters `json:"total"`    // the order total
	Deposit     bool           `json:"deposit"`  // a partial payment, the rest on delivery
	Channel     string         `json:"channel"`  // the payment app's name
	Accounts    []string       `json:"accounts"` // the numbers to transfer to
	Deadline    string         `json:"deadline,omitempty"`
	// State: awaiting (transfer and write the number), checking (number written, waiting for the
	// receipt), paid, failed (time passed; the store will contact), closed (no transfer needed).
	State     string `json:"state"`
	Reference string `json:"reference,omitempty"`
}

func (s *Store) payOrder(ctx context.Context, tx pgx.Tx, tid uuid.UUID, token string) (string, error) {
	var id string
	err := tx.QueryRow(ctx, `SELECT order_id::text FROM pay_links WHERE tenant_id = $1 AND token = $2`, tid, token).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrPayLinkNotFound
	}
	return id, err
}

// PayInfoByToken reads the payment page of a link.
func (s *Store) PayInfoByToken(ctx context.Context, token string) (PayInfo, error) {
	tid, ok := tenantOfToken(token)
	if !ok {
		return PayInfo{}, ErrPayLinkNotFound
	}
	var info PayInfo
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		id, err := s.payOrder(ctx, tx, tid, token)
		if err != nil {
			return err
		}
		o, err := loadOrder(ctx, tx, tid, id, false)
		if err != nil {
			return err
		}
		fs, err := loadFlowSettings(ctx, tx, tid)
		if err != nil {
			return err
		}
		ms := MoneySummary(o)
		info = PayInfo{OrderNumber: o.OrderNumber, StoreName: fs.StoreName, Amount: ms.PrepaidMissing, Total: o.Total, Deposit: o.PaymentPlan == "deposit"}
		state := "closed"
		if t := o.Transfer; t != nil {
			info.Deadline, info.Reference = t.Deadline, t.Reference
			state = t.State
			if state == "matched" {
				state = "paid"
			}
			var name string
			var accounts []byte
			_ = tx.QueryRow(ctx, `SELECT name, COALESCE(settings->'accounts', '[]'::jsonb) FROM integrations WHERE tenant_id = $1 AND id = $2`,
				tid, t.Channel).Scan(&name, &accounts)
			info.Channel = name
			_ = json.Unmarshal(accounts, &info.Accounts)
		}
		if o.DeliveryStatus == "cancelled_before_ship" {
			state = "closed"
		}
		info.State = state
		return nil
	})
	return info, err
}

// SubmitPayReference records the transaction number the customer wrote on the page, then matches.
func (s *Store) SubmitPayReference(ctx context.Context, token, reference string) error {
	tid, ok := tenantOfToken(token)
	if !ok {
		return ErrPayLinkNotFound
	}
	var id string
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var err error
		id, err = s.payOrder(ctx, tx, tid, token)
		return err
	})
	if err != nil {
		return err
	}
	_, err = s.SubmitTransferReference(ctx, tid, id, reference)
	return err
}
