package orders

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
)

// The customer's payment page (owner, 2026-11-26): each order that waits for a wallet transfer
// gets a secret link, sent on WhatsApp with the order and the reminders. It opens the payment page of
// the CoCo Pay server (internal/cocopay), asked for with what the order needs at that moment.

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

// PayLinkInTx is payLink for other packages (the store sends a transfer order to its pay page).
func PayLinkInTx(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string) (string, error) {
	return payLink(ctx, tx, tid, orderID)
}

// payLink returns the order's payment page address, making its token the first time.
func payLink(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string) (string, error) {
	if payBaseURL == "" {
		return "", nil
	}
	token, err := payCode(ctx, tx, tid, orderID)
	if err != nil {
		return "", err
	}
	return payBaseURL + token, nil
}

// payCode is the order's pay page code, made on first use (WhatsApp buttons reach it through a
// message link, which builds the page address on tap).
func payCode(ctx context.Context, tx pgx.Tx, tid uuid.UUID, orderID string) (string, error) {
	var token string
	err := tx.QueryRow(ctx, `SELECT token FROM pay_links WHERE tenant_id = $1 AND order_id = coco_uuid($2)`, tid, orderID).Scan(&token)
	if errors.Is(err, pgx.ErrNoRows) {
		if token, err = newPayCode(ctx, tx, tid); err != nil {
			return "", err
		}
		// Two callers making the first link at once (the merchant and the WhatsApp button) must
		// both get the one link, not a conflict error: the loser reads the winner's token.
		err = tx.QueryRow(ctx, `INSERT INTO pay_links (tenant_id, order_id, token) VALUES ($1, $2::uuid, $3)
			ON CONFLICT (tenant_id, order_id) DO NOTHING RETURNING token`, tid, orderID, token).Scan(&token)
		if errors.Is(err, pgx.ErrNoRows) {
			err = tx.QueryRow(ctx, `SELECT token FROM pay_links WHERE tenant_id = $1 AND order_id = coco_uuid($2)`, tid, orderID).Scan(&token)
		}
	}
	return token, err
}

// sendPaymentLink sends the payment page on WhatsApp to a new order that waits for a transfer.
func sendPaymentLink(s *step) error {
	o := s.order
	if o.Transfer == nil || o.Transfer.State != "awaiting" || !s.rules.WhatsAppReady || !hasWhatsApp(o) {
		return nil
	}
	if err := s.payMessage("payment_link", "order_confirm_pay"); err != nil {
		return err
	}
	s.note("message", "رابط صفحة الدفع في طريقه للعميل عبر واتساب")
	return nil
}

// PayRequest is what CoCo Pay needs to take an order's money. It never includes the customer's details.
type PayRequest struct {
	OrderID   string
	Reference string // one payment each: the order, and how many transfers it had before
	Number    string
	StoreName string
	Phone     string // the store's, for a customer whose payment was not found
	WhatsApp  string
	Minutes   int // the page's countdown
	Amount    money.Piasters
	Channel   string
	Accounts  []string
	Since     time.Time
	State     string // open, paid, or closed (no transfer is needed any more)
}

func (s *Store) payOrder(ctx context.Context, tx pgx.Tx, tid uuid.UUID, token string) (string, error) {
	var id string
	err := tx.QueryRow(ctx, `SELECT order_id::text FROM pay_links WHERE tenant_id = $1 AND token = $2`, tid, token).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrPayLinkNotFound
	}
	return id, err
}

// PayRequestOf reads what a payment link asks for now.
func (s *Store) PayRequestOf(ctx context.Context, token string) (uuid.UUID, PayRequest, error) {
	token = normalizeToken(token)
	tid, ok := s.tenantOfToken(ctx, token)
	if !ok {
		return uuid.Nil, PayRequest{}, ErrPayLinkNotFound
	}
	var p PayRequest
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
		p = PayRequest{OrderID: id, Reference: id, Number: o.OrderNumber, StoreName: fs.StoreName, Minutes: fs.WA.PayMinutes, Amount: MoneySummary(o).PrepaidMissing, State: "open"}
		n := 0
		for _, e := range o.Ledger {
			if e.Kind == "transfer" {
				n++
			}
		}
		if n > 0 {
			p.Reference = fmt.Sprintf("%s:%d", id, n)
		}
		switch {
		case o.Transfer == nil || o.DeliveryStatus == "cancelled_before_ship":
			p.State = "closed"
			return nil
		case p.Amount <= 0:
			p.State = "paid"
			return nil
		}
		p.Channel = o.Transfer.Channel
		p.Since, _ = time.Parse(time.RFC3339, o.Transfer.StartedAt)
		err = tx.QueryRow(ctx, `SELECT COALESCE((SELECT ARRAY(SELECT a FROM jsonb_array_elements_text(settings->'accounts') a WHERE NOT COALESCE(settings->'hiddenAccounts', '[]'::jsonb) ? a) FROM integrations
				WHERE tenant_id = $1 AND id = $2 AND jsonb_typeof(settings->'accounts') = 'array'), '{}'),
			COALESCE((SELECT store->>'phone' FROM store_settings WHERE tenant_id = $1), ''), COALESCE((SELECT store->>'whatsapp' FROM store_settings WHERE tenant_id = $1), '')`,
			tid, p.Channel).Scan(&p.Accounts, &p.Phone, &p.WhatsApp)
		return err
	})
	return tid, p, err
}

// PayStore is the store's name and payment page countdown, as the CoCo Pay server should know them.
func (s *Store) PayStore(ctx context.Context, tid uuid.UUID) (name string, minutes int, err error) {
	err = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		fs, err := loadFlowSettings(ctx, tx, tid)
		name, minutes = fs.StoreName, fs.WA.PayMinutes
		return err
	})
	return name, minutes, err
}

// normalizeToken accepts a short code typed in small letters.
func normalizeToken(token string) string {
	if len(token) == 8 {
		return strings.ToUpper(token)
	}
	return token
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
