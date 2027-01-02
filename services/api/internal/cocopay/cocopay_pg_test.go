package cocopay

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
)

type openLimiter struct{}

func (openLimiter) Allow(context.Context, string, int, time.Duration) (bool, int, time.Duration, error) {
	return true, 1, 0, nil
}

// fakeServer stands for the CoCo Pay server: it keeps the last payment asked for. The real one is run
// against the platform in e2e/tests/coco-pay.spec.ts.
type fakeServer struct {
	sync.Mutex
	asked   paymentInput
	payment map[string]any
	phones  []map[string]any
	store   string
}

func (f *fakeServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.Lock()
	defer f.Unlock()
	if r.Header.Get("Authorization") != "Bearer key" {
		http.Error(w, "no", http.StatusUnauthorized)
		return
	}
	var out any = map[string]any{}
	switch {
	case r.Method == http.MethodPut:
		f.store = r.URL.Path
	case r.Header.Get("X-Store") == "":
		http.Error(w, "no store", http.StatusBadRequest)
		return
	case r.URL.Path == "/v1/payments":
		_ = json.NewDecoder(r.Body).Decode(&f.asked)
		out = map[string]any{"pay_url": "https://pay.example/p/abc"}
	case strings.HasPrefix(r.URL.Path, "/v1/payments/") && f.payment != nil:
		out = f.payment
	case r.URL.Path == "/v1/devices":
		out = map[string]any{"data": f.phones}
	case r.URL.Path == "/v1/pair-codes":
		out = map[string]any{"link": "https://pay.example/pair#x", "expires_at": time.Now()}
	default:
		http.NotFound(w, r)
		return
	}
	_ = json.NewEncoder(w).Encode(out)
}

// From the link on WhatsApp to a paid order: the link opens the server's page with what the order needs,
// and the server's message is believed only after the payment is read from it.
func TestOrderPaidThroughTheServer(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "pay-"+suffix, "المالك", "", "pay-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO integrations (id, tenant_id, kind, name, installed, enabled, settings) VALUES
			('coco_pay', $1, 'payment', 'فودافون كاش', true, true, '{"accounts":["01023160657"]}')`, tid)
		if err == nil {
			_, err = tx.Exec(ctx, `UPDATE store_settings SET store = store || '{"phone":"01012345678","whatsapp":"123"}' WHERE tenant_id = $1`, tid)
		}
		return err
	}); err != nil {
		t.Fatal(err)
	}
	fake := &fakeServer{}
	srv := httptest.NewServer(fake)
	defer srv.Close()
	store := orders.NewStore(pool)
	store.SetPayURL("https://example.com/pay/")
	defer store.SetPayURL("")
	h := NewHandler(pool, store, NewClient(srv.URL, "key", "http://hook"), openLimiter{})
	r := chi.NewRouter()
	h.PageRoute(r)
	h.PublicRoutes(r)
	from := "127.0.0.1"
	call := func(method, path, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.RemoteAddr = from
		r.ServeHTTP(w, req)
		return w
	}

	o, err := store.Create(ctx, tid, orders.CreateRequest{
		CustomerName: "دينا", CustomerPhone: "01098765432", CustomerGovernorate: "القاهرة", CustomerAddress: "مدينة نصر",
		Items: []orders.OrderItem{{Name: "حذاء", Quantity: 1, UnitPrice: 38000}}, Total: 38000, Carrier: "bosta", PaymentPlan: "wallet",
		Transfer: &orders.TransferInput{Channel: "coco_pay"},
	}, "المالك")
	if err != nil {
		t.Fatal(err)
	}
	link, err := store.PayLinkOf(ctx, tid, o.ID)
	if err != nil {
		t.Fatal(err)
	}
	path := "/pay/" + link[strings.LastIndex(link, "/")+1:]

	if w := call("GET", path, ""); w.Code != http.StatusFound || w.Header().Get("Location") != "https://pay.example/p/abc" {
		t.Fatalf("the link: %d %s", w.Code, w.Body)
	}
	in := fake.asked
	if fake.store != "/v1/stores/"+tid.String() || in.Reference != o.ID || in.Label != o.OrderNumber || in.Amount != 38000 || in.Since == nil ||
		len(in.Accounts) != 1 || in.Accounts[0] != (account{"wallet", "01023160657"}) || in.Contact["phone"] != "01012345678" || in.Contact["whatsapp"] != "" {
		t.Fatalf("asked for: %s %+v", fake.store, in)
	}

	from = "203.0.113.7"
	if w := call("POST", "/webhooks/coco-pay", "{}"); w.Code != http.StatusNotFound {
		t.Fatalf("a visitor reached the server's door: %d", w.Code)
	}
	from = "127.0.0.1"
	hook := func(kind string) int {
		return call("POST", "/webhooks/coco-pay", `{"type":"`+kind+`","store_id":"`+tid.String()+`","data":{"id":"`+uuid.NewString()+`","status":"paid"}}`).Code
	}
	state := func() orders.OrderView {
		v, err := store.Get(ctx, tid, o.ID)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	// A made up message: the server knows no such payment.
	if code := hook("payment.paid"); code != http.StatusNoContent || state().MoneySummary.Transferred != 0 {
		t.Fatalf("a made up message: %d %+v", code, state().MoneySummary)
	}
	fake.payment = map[string]any{"reference": o.ID, "status": "failed", "claims": []string{"1111", "4821"}}
	if code := hook("payment.failed"); code != http.StatusNoContent || state().Transfer.Reference != "4821" {
		t.Fatalf("digits with no message: %d %+v", code, state().Transfer)
	}
	// Confirmed in the server by a person is not this platform's word.
	fake.payment = map[string]any{"reference": o.ID, "status": "paid", "paid_by": "manual", "claims": []string{"4821"}}
	if hook("payment.paid"); state().MoneySummary.Transferred != 0 {
		t.Fatal("money without a transfer")
	}
	fake.payment = map[string]any{"reference": o.ID, "status": "paid", "paid_by": "auto", "claims": []string{"1111", "4821"},
		"transfer": map[string]any{"id": uuid.NewString(), "amount": 38000, "last4": []string{"9999", "4821"}}}
	for range 2 {
		if code := hook("payment.paid"); code != http.StatusNoContent {
			t.Fatalf("paid: %d", code)
		}
	}
	if v := state(); v.PaymentStatus != "paid" || v.MoneySummary.Transferred != 38000 || v.Transfer.Reference != "4821" {
		t.Fatalf("paid: %s %+v %+v", v.PaymentStatus, v.MoneySummary, v.Transfer)
	}
	if w := call("GET", path, ""); w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "تم تأكيد الدفع") {
		t.Fatalf("the link of a paid order: %d", w.Code)
	}
	if w := call("GET", "/pay/ZZZZZZZZ", ""); w.Code != http.StatusNotFound {
		t.Fatalf("a wrong link: %d", w.Code)
	}

	// A silent phone is told once for each silence, and not when it is back.
	phone := uuid.NewString()
	silent := func() (n int) {
		if w := call("POST", "/webhooks/coco-pay", `{"type":"device.silent","store_id":"`+tid.String()+`","data":{"id":"`+phone+`"}}`); w.Code != http.StatusNoContent {
			t.Fatalf("silent: %d", w.Code)
		}
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE tenant_id = $1 AND kind = 'pay_phone'`, tid).Scan(&n)
		}); err != nil {
			t.Fatal(err)
		}
		return n
	}
	block := func(want bool, what string) {
		t.Helper()
		if why, err := h.Block(ctx, tid); err != nil || (why != "") != want {
			t.Errorf("%s: %q %v", what, why, err)
		}
	}
	fake.phones = nil
	block(true, "no phone")
	fake.phones = []map[string]any{{"id": phone, "name": "سامسونج", "last_seen_at": time.Now()}}
	block(true, "a phone with its setup not finished")
	fake.phones[0]["health"] = map[string]any{"sms": true, "senders": 2}
	block(false, "a ready phone")
	if n := silent(); n != 0 {
		t.Fatalf("a phone that is back: %d", n)
	}
	fake.phones[0]["last_seen_at"] = time.Now().Add(-4 * time.Hour)
	block(true, "a silent phone")
	only := fake.phones
	fake.phones = append(only[:1:1], map[string]any{"id": uuid.New(), "last_seen_at": time.Now(), "health": map[string]any{"sms": true, "senders": 1}})
	block(false, "a ready phone after a silent one")
	fake.phones = only
	for range 2 {
		if n := silent(); n != 1 {
			t.Fatalf("silent notices: %d, want 1", n)
		}
	}

	// Without the server the link says so, and the order is as it was.
	srv.Close()
	o2 := newOrder(t, store, tid)
	link, _ = store.PayLinkOf(ctx, tid, o2)
	if w := call("GET", "/pay/"+link[strings.LastIndex(link, "/")+1:], ""); w.Code != http.StatusServiceUnavailable {
		t.Fatalf("server down: %d", w.Code)
	}
}

func newOrder(t *testing.T, store *orders.Store, tid uuid.UUID) string {
	t.Helper()
	v, err := store.Create(context.Background(), tid, orders.CreateRequest{
		CustomerName: "منى", CustomerPhone: "01198765432", CustomerGovernorate: "القاهرة", CustomerAddress: "المعادي",
		Items: []orders.OrderItem{{Name: "حذاء", Quantity: 1, UnitPrice: 20000}}, Total: 20000, Carrier: "bosta", PaymentPlan: "wallet",
		Transfer: &orders.TransferInput{Channel: "coco_pay"},
	}, "المالك")
	if err != nil {
		t.Fatal(err)
	}
	return v.ID
}
