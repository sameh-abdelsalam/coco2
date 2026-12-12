package billing

import (
	"context"
	"crypto/hmac"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

func sign(secret string, c Callback) string {
	m := hmac.New(sha512.New, []byte(secret))
	m.Write([]byte(c.ProductCode + c.Amount + c.ProductType + c.PaymentMethod + c.Status + c.EasykashRef + c.CustomerReference))
	return hex.EncodeToString(m.Sum(nil))
}

// A signed PAID callback adds one year once; a replay, a forged signature or a short amount adds nothing.
func TestCallbackExtendsOnce(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "store-"+suffix, "المالك", "", "owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, DefaultPrice)
	ek := EasyKash{APIKey: "k", HMACSecret: "secret"}
	h := NewHandler(s, ek, "https://x/settings/subscription", slog.New(slog.NewTextHandler(io.Discard, nil)))
	r := chi.NewRouter()
	h.PublicRoutes(r)

	post := func(c Callback) int {
		body, _ := json.Marshal(map[string]any{"ProductCode": c.ProductCode, "PaymentMethod": c.PaymentMethod, "ProductType": c.ProductType,
			"Amount": c.Amount, "status": c.Status, "easykashRef": c.EasykashRef, "customerReference": c.CustomerReference, "signatureHash": c.SignatureHash,
			"BuyerEmail": "a@b.co", "BuyerMobile": "01000000000", "BuyerName": "x", "Timestamp": "1626166791", "voucher": "", "VoucherData": ""})
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/webhooks/easykash", strings.NewReader(string(body))))
		return rec.Code
	}
	until := func() *time.Time {
		st, err := s.Status(ctx, u.TenantID)
		if err != nil {
			t.Fatal(err)
		}
		return st.PaidUntil
	}

	pid, _, _, email, err := s.Start(ctx, u.TenantID, u.ID, "9m", "card", "01000000000")
	if err != nil || email != "owner-"+suffix+"@example.com" {
		t.Fatalf("start: %v %q", err, email)
	}
	c := Callback{ProductCode: "EDV1", PaymentMethod: "Credit & Debit Card", ProductType: "Direct Pay", Amount: "10000.00",
		Status: "PAID", EasykashRef: "123", CustomerReference: u.TenantID.String() + "." + pid.String()}

	trial := until() // the free week from sign-up
	if trial == nil || trial.After(time.Now().AddDate(0, 0, 8)) {
		t.Fatalf("trial: %v", trial)
	}
	forged := c
	forged.SignatureHash = sign("wrong", c)
	if code := post(forged); code != http.StatusUnauthorized || !until().Equal(*trial) {
		t.Fatalf("forged callback: %d %v", code, until())
	}

	short := c
	short.Amount = "100.00"
	short.SignatureHash = sign("secret", short)
	if code := post(short); code != http.StatusOK || !until().Equal(*trial) {
		t.Fatalf("underpaid callback: %d %v", code, until())
	}

	c.SignatureHash = sign("secret", c)
	if code := post(c); code != http.StatusOK {
		t.Fatalf("paid callback: %d", code)
	}
	first := until()
	if first == nil || first.Before(time.Now().AddDate(1, 0, -1)) {
		t.Fatalf("paid_until not a year ahead: %v", first)
	}
	if code := post(c); code != http.StatusOK || !until().Equal(*first) {
		t.Fatalf("replay changed paid_until: %d %v -> %v", code, first, until())
	}

	// A second year starts from the current end, not from today.
	pid2, _, _, _, _ := s.Start(ctx, u.TenantID, u.ID, "9m", "card", "01000000000")
	c2 := c
	c2.Status = "DELIVERED" // EasyKash's other paid word, as in the inquiry answer
	c2.CustomerReference = u.TenantID.String() + "." + pid2.String()
	c2.SignatureHash = sign("secret", c2)
	if code := post(c2); code != http.StatusOK || until().Before(first.AddDate(1, 0, -1)) {
		t.Fatalf("second year: %d %v", code, until())
	}
}

// A payment whose callback never came is settled when the owner opens the page: EasyKash's inquiry
// says PAID, so the year is added once; NEW changes nothing.
func TestStatusSettlesMissedPayment(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "store-"+suffix, "المالك", "", "owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	status := "NEW"
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/cash-api/inquire" || r.Header.Get("authorization") != "k" {
			http.Error(w, "bad", http.StatusBadRequest)
			return
		}
		_, _ = io.WriteString(w, `{"status":"`+status+`","Amount":"10,000.00","PaymentMethod":"Cash Through Fawry","easykashRef":123}`)
	}))
	defer fake.Close()
	old := apiBase
	apiBase = fake.URL
	defer func() { apiBase = old }()

	s := NewStore(pool, DefaultPrice)
	h := NewHandler(s, EasyKash{APIKey: "k", HMACSecret: "secret"}, "", slog.New(slog.NewTextHandler(io.Discard, nil)))
	if _, _, _, _, err := s.Start(ctx, u.TenantID, u.ID, "9m", "card", "01000000000"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE tenants SET paid_until = NULL WHERE id = $1`, u.TenantID); err != nil { // the free week ended
		t.Fatal(err)
	}
	open := func() Status {
		h.settle(ctx, u.TenantID)
		st, err := s.Status(ctx, u.TenantID)
		if err != nil {
			t.Fatal(err)
		}
		return st
	}
	if st := open(); st.Active {
		t.Fatal("NEW payment counted")
	}
	// Asked again within the minute: EasyKash is not called (checked_at), so still unpaid.
	status = "PAID"
	if st := open(); st.Active {
		t.Fatal("EasyKash asked again within a minute")
	}
	if err := db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE subscription_payments SET checked_at = NOW() - INTERVAL '2 minutes' WHERE tenant_id = $1`, u.TenantID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	first := open()
	if !first.Active || first.PaidUntil.Before(time.Now().AddDate(1, 0, -1)) {
		t.Fatalf("missed payment not settled: %+v", first)
	}
	if again := open(); !again.PaidUntil.Equal(*first.PaidUntil) {
		t.Fatal("settled twice")
	}
}

// An owner with no email (older accounts) gets a clear refusal, not a server error, and no
// payment row is opened against the hourly cap.
func TestStartWithoutOwnerEmail(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "noemail-"+suffix, "المالك", "", "noemail-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE users SET email = NULL WHERE id = $1`, u.ID); err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, DefaultPrice)
	if _, _, _, _, err := s.Start(ctx, u.TenantID, u.ID, "9m", "card", "01000000000"); err != ErrNoOwnerEmail {
		t.Fatalf("start without email: %v", err)
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM subscription_payments WHERE tenant_id = $1`, u.TenantID).Scan(&n); err != nil || n != 0 {
		t.Fatalf("payments opened: %d %v", n, err)
	}
}
