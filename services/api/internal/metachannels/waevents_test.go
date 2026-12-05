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
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

func TestParseKeepsAdClickID(t *testing.T) {
	raw := `{"object":"whatsapp_business_account","entry":[{"changes":[{"value":{"metadata":{"phone_number_id":"P1"},
		"messages":[{"id":"m1","from":"201011111111","timestamp":"1700000000","type":"text","text":{"body":"hi"},"referral":{"ctwa_clid":"CLID1"}}]}}]}]}`
	in, err := parseWebhook([]byte(raw))
	if err != nil || len(in) != 1 || in[0].ctwaClid != "CLID1" {
		t.Fatalf("%v %+v", err, in)
	}
}

// An order of an ad-opened chat goes to Meta once, as a Purchase with the click id.
func TestSyncWhatsAppOrdersReportsOnce(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	var mu sync.Mutex
	var events []map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		raw, _ := io.ReadAll(r.Body)
		switch {
		case strings.HasSuffix(r.URL.Path, "/WABA1/dataset"):
			_, _ = w.Write([]byte(`{"id":"DS1"}`))
		case strings.HasSuffix(r.URL.Path, "/DS1/events"):
			var b struct {
				Data []map[string]any `json:"data"`
			}
			_ = json.Unmarshal(raw, &b)
			events = append(events, b.Data...)
			_, _ = w.Write([]byte(`{}`))
		default:
			http.NotFound(w, r)
		}
	}))
	old := graphBase
	graphBase = srv.URL
	t.Cleanup(func() { graphBase = old; srv.Close() })

	s, err := NewSender(pool, "app-secret", "SYS")
	if err != nil {
		t.Fatal(err)
	}
	tid := uuid.New()
	ext := "wa-" + tid.String()[:8]
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, ext); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO meta_channel_routes (external_id, tenant_id) VALUES ($1, $2)`, ext, tid); err != nil {
		t.Fatal(err)
	}
	click := time.Now().Add(-time.Hour)
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		var ch uuid.UUID
		if err := tx.QueryRow(ctx, `INSERT INTO meta_channels (tenant_id, kind, external_id, sealed_token, waba_id) VALUES ($1, 'whatsapp', $2, '\x00', 'WABA1') RETURNING id`, tid, ext).Scan(&ch); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO conversations (tenant_id, channel_id, contact_external_id, contact_phone, ctwa_clid, ctwa_at) VALUES ($1, $2, '201011111111', '201011111111', 'CLID1', $3)`, tid, ch, click); err != nil {
			return err
		}
		for i, phone := range []string{"01011111111", "01099999999"} { // the second has no ad chat
			if _, err := tx.Exec(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone, total_piasters)
				VALUES ($1, $2, '', 'عميل', $3, 25000)`, tid, "WE-"+tid.String()[:6]+string(rune('a'+i)), phone); err != nil {
				return err
			}
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if _, err := s.syncStoreWAOrders(ctx, tid); err != nil {
			t.Fatal(err)
		}
	}
	if len(events) != 1 {
		t.Fatalf("events %v", events)
	}
	e := events[0]
	ud, _ := e["user_data"].(map[string]any)
	cd, _ := e["custom_data"].(map[string]any)
	if e["event_name"] != "Purchase" || e["action_source"] != "business_messaging" || ud["ctwa_clid"] != "CLID1" || cd["value"] != 250.0 {
		t.Fatalf("event %v", e)
	}
}

func TestParseConfirmButton(t *testing.T) {
	raw := `{"object":"whatsapp_business_account","entry":[{"changes":[{"value":{"metadata":{"phone_number_id":"P1"},
		"messages":[{"id":"m2","from":"201011111111","timestamp":"1700000000","type":"button","button":{"payload":"confirm","text":"تأكيد الطلب"}}]}}]}]}`
	in, err := parseWebhook([]byte(raw))
	if err != nil || len(in) != 1 || in[0].button != "confirm" || in[0].text != "تأكيد الطلب" {
		t.Fatalf("%v %+v", err, in)
	}
}
