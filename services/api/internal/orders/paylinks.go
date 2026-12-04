package orders

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/money"
)

// The customer's payment page (owner, 2026-11-26): each order that waits for a wallet transfer
// gets a secret link, sent on WhatsApp with the order and the reminders. The page shows the amount,
// the wallet numbers and the time left, takes the transaction number, and turns to "paid" once the
// koko Pay app on the merchant's phone reads the receipt and the API matches it.

// payBaseURL is where the page is served (PAY_URL, for example https://cocoorders.com/pay/).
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

// payCodeAlphabet has no characters that read alike (0/O, 1/I/L), so a code is easy to read aloud.
const payCodeAlphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

// newPayCode draws an 8-character code (31^8, about 850 billion), registered in pay_codes so the
// page can find its store; a clash with an existing code draws again.
func newPayCode(ctx context.Context, tx pgx.Tx, tid uuid.UUID) (string, error) {
	for try := 0; try < 8; try++ {
		b := make([]byte, 8)
		if _, err := rand.Read(b); err != nil {
			return "", err
		}
		code := make([]byte, 8)
		for i, v := range b {
			code[i] = payCodeAlphabet[int(v)%len(payCodeAlphabet)]
		}
		tag, err := tx.Exec(ctx, `INSERT INTO pay_codes (code, tenant_id) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING`, string(code), tid)
		if err != nil {
			return "", err
		}
		if tag.RowsAffected() == 1 {
			return string(code), nil
		}
	}
	return "", errors.New("no free payment code")
}

// tenantOfToken finds the store of a link: a short code through pay_codes, an older long token
// from the store id at its start (22 characters).
func (s *Store) tenantOfToken(ctx context.Context, token string) (uuid.UUID, bool) {
	if len(token) == 8 {
		var tid uuid.UUID
		err := s.pool.QueryRow(ctx, `SELECT tenant_id FROM pay_codes WHERE code = $1`, strings.ToUpper(token)).Scan(&tid)
		return tid, err == nil
	}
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
// PayLinkInTx is payLink for other packages (the store sends a transfer order to its pay page).
func PayLinkInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string) (string, error) {
	return payLink(ctx, tx, tid, orderID)
}

func payLink(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string) (string, error) {
	if payBaseURL == "" {
		return "", nil
	}
	var token string
	err := tx.QueryRow(ctx, `SELECT token FROM pay_links WHERE tenant_id = $1 AND order_id = koko_uuid($2)`, tid, orderID).Scan(&token)
	if errors.Is(err, pgx.ErrNoRows) {
		if token, err = newPayCode(ctx, tx, tid); err != nil {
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
// Formatted like the other messages (owner, 2026-11-26): bold headings, one fact per line.
func paymentLinkText(o FullOrder, storeName, missing, deadline, link string) string {
	var b strings.Builder
	fmt.Fprintf(&b, "مرحبًا *%s*\n", o.CustomerName)
	if storeName != "" {
		fmt.Fprintf(&b, "تم تسجيل طلبك رقم *%s* من *%s*\n\n", o.OrderNumber, storeName)
	} else {
		fmt.Fprintf(&b, "تم تسجيل طلبك رقم *%s*\n\n", o.OrderNumber)
	}
	fmt.Fprintf(&b, "*المبلغ المطلوب تحويله:* %s\n", missing)
	if deadline != "" {
		fmt.Fprintf(&b, "*آخر موعد للتحويل:* %s\n", deadline)
	}
	fmt.Fprintf(&b, "\nلإتمام الدفع افتح الرابط:\n%s", shortLink(link))
	return b.String()
}

// shortLink drops "https://" so WhatsApp shows the link short (it still opens it).
func shortLink(link string) string { return strings.TrimPrefix(link, "https://") }

// deadlineText writes a transfer deadline in Cairo time, like "3:45 م".
func deadlineText(o FullOrder) string {
	if o.Transfer == nil {
		return ""
	}
	d, err := time.Parse(time.RFC3339, o.Transfer.Deadline)
	if err != nil {
		return ""
	}
	loc, err := time.LoadLocation("Africa/Cairo")
	if err != nil {
		loc = time.FixedZone("EET", 2*60*60)
	}
	d = d.In(loc)
	h, part := d.Hour(), "ص"
	if h >= 12 {
		part = "م"
	}
	if h = h % 12; h == 0 {
		h = 12
	}
	return fmt.Sprintf("%d:%02d %s", h, d.Minute(), part)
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
	if err := s.enqueue("payment_link", paymentLinkText(o, s.settings.StoreName, MoneySummary(o).PrepaidMissing.Format(), deadlineText(o), link)); err != nil {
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
	token = normalizeToken(token)
	tid, ok := s.tenantOfToken(ctx, token)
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
func (s *Store) SubmitPayReference(ctx context.Context, token, reference, senderPhone string) error {
	token = normalizeToken(token)
	tid, ok := s.tenantOfToken(ctx, token)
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
	_, err = s.SubmitTransferReference(ctx, tid, id, reference, senderPhone)
	return err
}

// normalizeToken accepts a short code typed in small letters.
func normalizeToken(token string) string {
	if len(token) == 8 {
		return strings.ToUpper(token)
	}
	return token
}

// newPayToken makes the long token used before short codes (links sent then keep opening).
func newPayToken(tid uuid.UUID) (string, error) {
	r := make([]byte, 18)
	if _, err := rand.Read(r); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(tid[:]) + base64.RawURLEncoding.EncodeToString(r), nil
}

// PayLinkOf returns the payment page address of an order that still waits for a transfer, so the
// merchant can copy it and send it again (third live review, G-8: no link was shown anywhere).
func (s *Store) PayLinkOf(ctx context.Context, tid uuid.UUID, orderID string) (string, error) {
	var link string
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		o, err := loadOrder(ctx, tx, tid, orderID, false)
		if err != nil {
			return err
		}
		if o.Transfer == nil || o.Transfer.State == "matched" || MoneySummary(o).PrepaidMissing <= 0 {
			return &StepError{Message: "لا ينتظر هذا الطلب تحويلًا، فلا يوجد له رابط دفع."}
		}
		link, err = payLink(ctx, tx, tid, orderID)
		if err == nil && link == "" {
			return &StepError{Message: "صفحة الدفع غير مفعّلة على هذا الخادم."}
		}
		return err
	})
	return link, err
}
