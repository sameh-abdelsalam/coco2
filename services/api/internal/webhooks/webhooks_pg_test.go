package webhooks

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"io"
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

// A queued event reaches the store's endpoint signed with its secret; an endpoint that does not
// want the event gets nothing; a failing endpoint is retried later.
func TestDeliveries(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "wh-"+suffix, "المالك", "", "wh-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	var got []string
	ok := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		sig := r.Header.Get("X-Coco-Signature")
		parts := strings.SplitN(strings.TrimPrefix(sig, "t="), ",v1=", 2)
		mac := hmac.New(sha256.New, []byte("whsec_test"))
		mac.Write([]byte(parts[0] + "."))
		mac.Write(body)
		if len(parts) != 2 || parts[1] != hex.EncodeToString(mac.Sum(nil)) {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		got = append(got, r.Header.Get("X-Coco-Event"))
	}))
	defer ok.Close()
	bad := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusInternalServerError) }))
	defer bad.Close()

	sealer, err := NewSealer("0123456789abcdef0123456789abcdef")
	if err != nil {
		t.Fatal(err)
	}
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		for _, e := range []struct{ url, secret, events string }{
			{ok.URL, "whsec_test", "{}"}, {ok.URL + "/stock", "whsec_other", "{stock.changed}"}, {bad.URL, "whsec_bad", "{order.created}"},
		} {
			id := uuid.New()
			sealed, err := sealer.seal(tid, id, e.secret)
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `INSERT INTO webhook_endpoints (id, tenant_id, url, secret_sealed, events) VALUES ($1, $2, $3, $4, $5)`,
				id, tid, e.url, sealed, e.events); err != nil {
				return err
			}
		}
		return EnqueueInTx(ctx, tx, tid, OrderCreated, map[string]string{"number": "OR-1"})
	})
	if err != nil {
		t.Fatal(err)
	}
	w := NewWorker(pool, sealer)
	w.checkURL = func(string) error { return nil }
	w.client = http.DefaultClient
	if err := w.runTenant(ctx, tid, time.Now()); err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0] != OrderCreated {
		t.Fatalf("received: %v", got)
	}
	var sent, pending, attempts int
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT COUNT(*) FILTER (WHERE status = 'sent'), COUNT(*) FILTER (WHERE status = 'pending'), COALESCE(MAX(attempts) FILTER (WHERE status = 'pending'), 0)
			FROM webhook_deliveries WHERE tenant_id = $1`, tid).Scan(&sent, &pending, &attempts)
	}); err != nil {
		t.Fatal(err)
	}
	if sent != 1 || pending != 1 || attempts != 1 {
		t.Fatalf("sent %d pending %d attempts %d", sent, pending, attempts)
	}

	// The worker's list: the queued delivery put the store on it, it stays while one waits, leaves
	// once none does, and an address switched on again brings it back.
	listed := func() (l bool) {
		_ = pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM webhooks_due WHERE tenant_id = $1)`, tid).Scan(&l)
		return l
	}
	exec := func(sql string) {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error { _, err := tx.Exec(ctx, sql, tid); return err }); err != nil {
			t.Fatal(err)
		}
	}
	done := func() {
		t.Helper()
		if err := w.due.Done(ctx, pool, tid, w.due.Has); err != nil {
			t.Fatal(err)
		}
	}
	// The address that keeps failing is told once, from the third attempt.
	told := func() (n int) {
		_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE tenant_id = $1 AND kind = 'webhook'`, tid).Scan(&n)
		return n
	}
	for want, i := 0, 2; i <= 4; i++ {
		exec(`UPDATE webhook_deliveries SET next_at = NOW() - INTERVAL '1 minute' WHERE tenant_id = $1 AND status = 'pending'`)
		if err := w.runTenant(ctx, tid, time.Now()); err != nil {
			t.Fatal(err)
		}
		if i >= tellAfter {
			want = 1
		}
		if told() != want {
			t.Fatalf("after attempt %d: %d notifications, want %d", i, told(), want)
		}
	}
	if !listed() {
		t.Fatal("a queued delivery did not list its store")
	}
	if done(); !listed() {
		t.Fatal("the store left the list with a delivery waiting")
	}
	exec(`UPDATE webhook_endpoints SET active = false WHERE tenant_id = $1`)
	if done(); listed() {
		t.Fatal("the store stayed on the list with nothing to send")
	}
	exec(`UPDATE webhook_endpoints SET active = true WHERE tenant_id = $1`)
	if !listed() {
		t.Fatal("an address switched on again did not list its store")
	}
}

// The dashboard's test button queues a ping for the store's own endpoint and answers 404 for any
// other id (it answered 500 for every call before the production review of 2026-12-09).
func TestTestButton(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "wt-"+suffix, "المالك", "", "wt-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.New()
	if err := db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO webhook_endpoints (id, tenant_id, url, secret_sealed, events) VALUES ($1, $2, 'https://example.com/h', '\x00', '{}')`, id, u.TenantID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	const secret = "0123456789abcdef0123456789abcdef"
	token, err := auth.SignJWT(secret, auth.Claims{UserID: u.ID.String(), TenantID: u.TenantID.String(), Role: "owner"}, time.Hour, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	r := chi.NewRouter()
	r.Use(auth.RequireAuthWith(secret, nil))
	NewHandler(pool, nil).Routes(r)
	for path, want := range map[string]int{id.String(): http.StatusAccepted, uuid.NewString(): http.StatusNotFound, "x'--": http.StatusNotFound} {
		req := httptest.NewRequest(http.MethodPost, "/webhooks/"+path+"/test", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Errorf("%s: %d %s", path, rec.Code, rec.Body)
		}
	}
}

// What a store's turn did not reach keeps its own time, so an older event still goes before a newer one.
func TestPutBackKeepsOrder(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "wb-"+suffix, "المالك", "", "wb-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	sealer, err := NewSealer("0123456789abcdef0123456789abcdef")
	if err != nil {
		t.Fatal(err)
	}
	due := func() (n int) {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT count(*) FROM webhook_deliveries WHERE tenant_id = $1 AND status = 'pending' AND next_at = '2026-01-01'`, tid).Scan(&n)
		}); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		id := uuid.New()
		sealed, err := sealer.seal(tid, id, "whsec_test")
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO webhook_endpoints (id, tenant_id, url, secret_sealed, events) VALUES ($1, $2, 'https://example.com/h', $3, '{}')`, id, tid, sealed); err != nil {
			return err
		}
		if err := EnqueueInTx(ctx, tx, tid, OrderCreated, map[string]string{"number": "OR-1"}); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE webhook_deliveries SET next_at = '2026-01-01' WHERE tenant_id = $1`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	// The clean-up takes answered deliveries past 30 days, never one still waiting.
	left := func(status string) (n int) {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `UPDATE webhook_deliveries SET status = $2, created_at = NOW() - INTERVAL '31 days' WHERE tenant_id = $1`, tid, status); err != nil {
				return err
			}
			return nil
		}); err != nil {
			t.Fatal(err)
		}
		if err := Cleanup(ctx, pool); err != nil {
			t.Fatal(err)
		}
		_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT count(*) FROM webhook_deliveries WHERE tenant_id = $1`, tid).Scan(&n)
		})
		return n
	}
	if n := left("pending"); n != 1 {
		t.Fatalf("a waiting delivery was deleted: %d left", n)
	}
	w := NewWorker(pool, sealer)
	w.turn = -1 // over before the first call
	if err := w.runTenant(ctx, tid, time.Now()); err != nil || due() != 1 {
		t.Fatalf("not put back at its own time: %d %v", due(), err)
	}
	if n := left("sent"); n != 0 {
		t.Fatalf("an old answered delivery stayed: %d", n)
	}
}
