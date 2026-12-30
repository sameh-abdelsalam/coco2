package orders

import (
	"context"
	"encoding/base64"
	"errors"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// A wallet order sends its payment page on WhatsApp; the page shows the amount without the
// customer's details, takes the transaction number, and says "paid" once the receipt matches.
func TestPaymentPage(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	s.SetPayURL("https://pay.example/pay")
	defer s.SetPayURL("")
	tid := newTenant(t, pool)
	linkWhatsApp(t, s, tid, `{"whatsappEnabled": true, "autoSend": true, "replyHours": 6}`)
	ctx := context.Background()
	o := newWalletOrder(t, s, tid, 38000)
	if n := outboxCount(t, s, tid, "payment_link"); n != 1 {
		t.Fatalf("payment link messages: %d, want 1", n)
	}

	var token string
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT token FROM pay_links WHERE tenant_id = $1`, tid).Scan(&token)
	}); err != nil {
		t.Fatal(err)
	}
	if len(token) != 8 || strings.ContainsAny(token, "01OIL") {
		t.Fatalf("short code: %q", token)
	}
	// The dashboard copies the same link while the order waits (third live review, G-8).
	if link, err := s.PayLinkOf(ctx, tid, o.ID); err != nil || !strings.HasSuffix(link, token) {
		t.Fatalf("pay link for the dashboard: %q %v", link, err)
	}
	if _, err := s.PayInfoByToken(ctx, strings.ToLower(token)); err != nil {
		t.Fatalf("small letters: %v", err)
	}
	info, err := s.PayInfoByToken(ctx, token)
	if err != nil || info.OrderNumber != o.OrderNumber || info.Amount != 38000 || info.State != "awaiting" {
		t.Fatalf("page before paying: %+v %v", info, err)
	}
	if _, err := s.PayInfoByToken(ctx, "ZZZZZZZZ"); !errors.Is(err, ErrPayLinkNotFound) {
		t.Fatalf("a wrong link opened a page: %v", err)
	}
	if err := s.SubmitPayReference(ctx, token, "IP-555", ""); err != nil {
		t.Fatal(err)
	}
	if info, _ = s.PayInfoByToken(ctx, token); info.State != "checking" || info.Reference != "IP-555" {
		t.Fatalf("after the number: %+v", info)
	}
	if _, err := s.AddIncomingTransfer(ctx, tid, IncomingTransfer{Channel: "instapay", Amount: 38000, Reference: "IP-555"}); err != nil {
		t.Fatal(err)
	}
	if info, _ = s.PayInfoByToken(ctx, token); info.State != "paid" {
		t.Fatalf("after the receipt: %+v", info)
	}
	if _, err := s.PayLinkOf(ctx, tid, o.ID); err == nil {
		t.Fatal("a paid order must have no pay link to copy")
	}
}

func TestPayTokenCarriesTheStore(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	// The long token of links sent before the short codes: they keep opening.
	tok := base64.RawURLEncoding.EncodeToString(tid[:]) + strings.Repeat("a", 24)
	if got, ok := s.tenantOfToken(context.Background(), tok); !ok || got != tid {
		t.Fatalf("store from token: %v %v", got, ok)
	}
}
