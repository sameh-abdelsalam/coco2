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

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

// A queued event reaches the store's endpoint signed with its secret; an endpoint that does not
// want the event gets nothing; a failing endpoint is retried later.
func TestDeliveries(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "wh-"+suffix, "المالك", "wh-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	var got []string
	ok := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		sig := r.Header.Get("X-Koko-Signature")
		parts := strings.SplitN(strings.TrimPrefix(sig, "t="), ",v1=", 2)
		mac := hmac.New(sha256.New, []byte("whsec_test"))
		mac.Write([]byte(parts[0] + "."))
		mac.Write(body)
		if len(parts) != 2 || parts[1] != hex.EncodeToString(mac.Sum(nil)) {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		got = append(got, r.Header.Get("X-Koko-Event"))
	}))
	defer ok.Close()
	bad := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusInternalServerError) }))
	defer bad.Close()

	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO webhook_endpoints (tenant_id, url, secret, events) VALUES
			($1, $2, 'whsec_test', '{}'), ($1, $3, 'whsec_other', '{stock.changed}'), ($1, $4, 'whsec_bad', '{order.created}')`, tid, ok.URL, ok.URL+"/stock", bad.URL); err != nil {
			return err
		}
		return EnqueueInTx(ctx, tx, tid, OrderCreated, map[string]string{"number": "OR-1"})
	})
	if err != nil {
		t.Fatal(err)
	}
	w := NewWorker(pool)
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
}
