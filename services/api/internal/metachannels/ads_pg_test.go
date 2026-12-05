package metachannels

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

// One ad account with one pixel is chosen at once and fills tracking > Meta; disconnecting takes
// back only what the connect wrote, and a typed pixel is never touched.
func TestConnectAdsFillsTrackingAndDisconnectKeepsTyped(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer BIZ" {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":{"code":190,"message":"bad token"}}`))
			return
		}
		if strings.HasSuffix(r.URL.Path, "/adspixels") {
			_, _ = w.Write([]byte(`{"data":[{"id":"PX1","name":"Shop pixel"}]}`))
			return
		}
		_, _ = w.Write([]byte(`{"data":[{"id":"act_1","name":"Shop ads","currency":"EGP","account_status":1}]}`))
	}))
	old := graphBase
	graphBase = srv.URL
	t.Cleanup(func() { graphBase = old; srv.Close() })

	h, err := NewHandler(pool, Config{ServerSecret: "app-secret"})
	if err != nil {
		t.Fatal(err)
	}
	official, typed := uuid.New(), uuid.New()
	for _, tid := range []uuid.UUID{official, typed} {
		if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "ad-"+tid.String()[:8]); err != nil {
			t.Fatal(err)
		}
	}
	if err := h.connectAds(ctx, official, "BIZ"); err != nil {
		t.Fatal(err)
	}
	l, found, err := h.loadAdLink(ctx, official)
	if err != nil || !found || l.token != "BIZ" || l.accountID != "act_1" || l.pixelID != "PX1" {
		t.Fatalf("link %+v found %v err %v", l, found, err)
	}
	var id, token, source string
	var server bool
	read := func(tid uuid.UUID) {
		t.Helper()
		if err := pool.QueryRow(ctx, `SELECT COALESCE(tracking->'meta'->>'id', ''), COALESCE(tracking->'meta'->>'token', ''),
			COALESCE(tracking->'meta'->>'source', ''), COALESCE((tracking->>'serverSide')::bool, false)
			FROM store_settings WHERE tenant_id = $1`, tid).Scan(&id, &token, &source, &server); err != nil {
			t.Fatal(err)
		}
	}
	read(official)
	if id != "PX1" || token != "BIZ" || source != "meta" || !server {
		t.Fatalf("tracking after connect: %q %q %q %v", id, token, source, server)
	}

	// A store with a typed pixel: clearing the official pixel leaves it alone.
	if _, err := pool.Exec(ctx, `INSERT INTO store_settings (tenant_id, tracking) VALUES ($1, '{"meta":{"id":"MINE","token":"T"}}')`, typed); err != nil {
		t.Fatal(err)
	}
	for _, tid := range []uuid.UUID{official, typed} {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error { return applyPixel(ctx, tx, tid, "", "") }); err != nil {
			t.Fatal(err)
		}
	}
	read(official)
	if id != "" || token != "" || source != "" {
		t.Fatalf("official pixel not taken back: %q %q %q", id, token, source)
	}
	read(typed)
	if id != "MINE" || token != "T" {
		t.Fatalf("typed pixel changed: %q %q", id, token)
	}
}
