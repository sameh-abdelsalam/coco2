package metachannels

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

func TestMetaPhone(t *testing.T) {
	for in, want := range map[string]string{"01012345678": "201012345678", "1012345678": "201012345678", "٢٠١٠١٢٣٤٥٦٧٨": "201012345678", "٠١٠١٢٣٤٥٦٧٨": "201012345678", "201012345678": "201012345678", "00201012345678": "201012345678", "123": "", "": ""} {
		if got := metaPhone(in); got != want {
			t.Fatalf("%q: %q, want %q", in, got, want)
		}
	}
	if hashPhone("201012345678") == "201012345678" || len(hashPhone("1")) != 64 {
		t.Fatal("phones leave only as SHA-256 hex")
	}
}

// A switched-on list creates its audience once and sends only hashed phones of that list's customers.
func TestSyncAudiencesPushesHashedBuyers(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	var mu sync.Mutex
	var created int
	var sent []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		raw, _ := io.ReadAll(r.Body)
		switch {
		case strings.HasSuffix(r.URL.Path, "/customaudiences"):
			created++
			_, _ = w.Write([]byte(`{"id":"AUD1"}`))
		case strings.HasSuffix(r.URL.Path, "/AUD1/usersreplace"):
			var b struct {
				Payload struct {
					Data [][]string `json:"data"`
				} `json:"payload"`
			}
			_ = json.Unmarshal(raw, &b)
			for _, d := range b.Payload.Data {
				sent = append(sent, d[0])
			}
			_, _ = w.Write([]byte(`{}`))
		default:
			http.NotFound(w, r)
		}
	}))
	old := graphBase
	graphBase = srv.URL
	t.Cleanup(func() { graphBase = old; srv.Close() })

	s, err := NewSender(pool, "app-secret", "")
	if err != nil {
		t.Fatal(err)
	}
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "au-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	sealed, err := s.seal.seal(tid, adsSealID, "BIZ")
	if err != nil {
		t.Fatal(err)
	}
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO meta_ad_links (tenant_id, sealed_token, ad_account_id) VALUES ($1, $2, 'act_1')`, tid, sealed); err != nil {
			return err
		}
		// Tiers set by hand: the trigger would rate these order-less customers "new".
		if _, err := tx.Exec(ctx, `SET LOCAL session_replication_role = replica`); err != nil {
			return err
		}
		for i, c := range []struct{ phone, tier string }{{"01011111111", "trusted"}, {"01022222222", "good"}, {"01033333333", "risky"}} {
			if _, err := tx.Exec(ctx, `INSERT INTO customers (tenant_id, name, phone, governorate, tier) VALUES ($1, $2, $3, '', $4)`, tid, "c"+string(rune('a'+i)), c.phone, c.tier); err != nil {
				return err
			}
		}
		_, err := tx.Exec(ctx, `INSERT INTO meta_audiences (tenant_id, kind, enabled) VALUES ($1, 'buyers', true)`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO ads_linked_tenants (tenant_id) VALUES ($1)`, tid); err != nil {
		t.Fatal(err)
	}
	if _, err := s.syncStoreAudiences(ctx, tid); err != nil {
		t.Fatal(err)
	}
	// A second pass the same day sends nothing: the list is due once a day.
	if _, err := s.syncStoreAudiences(ctx, tid); err != nil {
		t.Fatal(err)
	}
	// A day later with the same people: due again, but nothing is sent (same fingerprint).
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE meta_audiences SET synced_at = NOW() - INTERVAL '2 days' WHERE tenant_id = $1`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	var due bool
	if err := pool.QueryRow(ctx, `SELECT audiences_due_at <= NOW() FROM ads_linked_tenants WHERE tenant_id = $1`, tid).Scan(&due); err != nil || !due {
		t.Fatalf("due %v %v", due, err)
	}
	if _, err := s.syncStoreAudiences(ctx, tid); err != nil {
		t.Fatal(err)
	}
	want := map[string]bool{hashPhone("201011111111"): true, hashPhone("201022222222"): true}
	if created != 1 || len(sent) != 2 || !want[sent[0]] || !want[sent[1]] {
		t.Fatalf("created %d, sent %v", created, sent)
	}
	var people int
	var audID string
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT people, audience_id FROM meta_audiences WHERE tenant_id = $1 AND kind = 'buyers'`, tid).Scan(&people, &audID)
	}); err != nil {
		t.Fatal(err)
	}
	if people != 2 || audID != "AUD1" {
		t.Fatalf("people %d audience %q", people, audID)
	}
}
