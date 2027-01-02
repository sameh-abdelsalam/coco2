package orders

import (
	"context"
	"encoding/base64"
	"errors"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// A wallet order sends its payment page on WhatsApp, and the link asks for what the order still needs.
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
	if _, _, err := s.PayRequestOf(ctx, strings.ToLower(token)); err != nil {
		t.Fatalf("small letters: %v", err)
	}
	got, p, err := s.PayRequestOf(ctx, token)
	if err != nil || got != tid || p.OrderID != o.ID || p.Reference != o.ID || p.Number != o.OrderNumber || p.Amount != 38000 || p.State != "open" || p.Channel != "coco_pay" || p.Since.IsZero() {
		t.Fatalf("before paying: %+v %v", p, err)
	}
	if _, _, err := s.PayRequestOf(ctx, "ZZZZZZZZ"); !errors.Is(err, ErrPayLinkNotFound) {
		t.Fatalf("a wrong link opened a page: %v", err)
	}
	// A part of it arrived: the rest is asked for as a payment of its own.
	arrive(t, s, tid, o.ID, uuid.NewString(), "5555", 30000)
	if _, p, _ = s.PayRequestOf(ctx, token); p.Amount != 8000 || p.Reference != o.ID+":1" || p.State != "open" {
		t.Fatalf("after a part: %+v", p)
	}
	arrive(t, s, tid, o.ID, uuid.NewString(), "6666", 8000)
	if _, p, _ = s.PayRequestOf(ctx, token); p.State != "paid" {
		t.Fatalf("after the rest: %+v", p)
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
