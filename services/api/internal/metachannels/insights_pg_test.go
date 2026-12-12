package metachannels

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// The daily read stores Meta's spend per campaign and day, replacing the window so a re-read never
// doubles, and skips a malformed row without losing the rest.
func TestSyncSpendStoresOnceAndSkipsBadRows(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"data":[
			{"campaign_id":"c1","campaign_name":"summer","spend":"120.50","impressions":"1000","clicks":"40","account_currency":"EGP","date_start":"2026-12-04"},
			{"campaign_id":"c2","campaign_name":"bad","spend":"oops","account_currency":"EGP","date_start":"2026-12-04"}]}`))
	}))
	old := graphBase
	graphBase = srv.URL
	t.Cleanup(func() { graphBase = old; srv.Close() })

	s, err := NewSender(pool, "app-secret", "")
	if err != nil {
		t.Fatal(err)
	}
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "sp-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	sealed, err := s.seal.seal(tid, adsSealID, "BIZ")
	if err != nil {
		t.Fatal(err)
	}
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO meta_ad_links (tenant_id, sealed_token, ad_account_id, currency) VALUES ($1, $2, 'act_1', 'EGP')`, tid, sealed)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO ads_linked_tenants (tenant_id) VALUES ($1)`, tid); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC)
	for i := 0; i < 2; i++ { // the second read covers the same days
		if err := s.syncStoreSpend(ctx, tid, now); err != nil {
			t.Fatal(err)
		}
	}
	var rows int
	var spend, clicks int64
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT COUNT(*), COALESCE(SUM(spend_minor), 0), COALESCE(SUM(clicks), 0) FROM ad_spend_daily WHERE tenant_id = $1`, tid).Scan(&rows, &spend, &clicks)
	}); err != nil {
		t.Fatal(err)
	}
	if rows != 1 || spend != 12050 || clicks != 40 {
		t.Fatalf("rows %d spend %d clicks %d, want 1, 12050, 40", rows, spend, clicks)
	}
}

func TestMinorUnits(t *testing.T) {
	for in, want := range map[string]int64{"0": 0, "1.5": 150, "120.50": 12050, "0.07": 7, "999999.99": 99999999} {
		if got, err := minorUnits(in); err != nil || got != want {
			t.Fatalf("%q: %d %v, want %d", in, got, err, want)
		}
	}
	for _, bad := range []string{"", "x", "-1", "NaN", "+Inf", "1e30"} {
		if _, err := minorUnits(bad); err == nil {
			t.Fatalf("%q accepted", bad)
		}
	}
}
