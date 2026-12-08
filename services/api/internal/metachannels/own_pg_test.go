package metachannels

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"

	"koko/services/api/internal/platform/testdb"
)

// The merchant's own wording goes only once Meta approved it and the merchant chose it; until then
// the fixed text goes.
func TestSendTemplateUsesApprovedOwnWording(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	s, _ := NewSender(pool, "app-secret", "SYS")
	var sent string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var b struct {
			Template struct {
				Name string `json:"name"`
			} `json:"template"`
		}
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &b)
		sent = b.Template.Name
		_, _ = w.Write([]byte(`{"messages":[{"id":"wamid.1"}]}`))
	}))
	old := graphBase
	graphBase = srv.URL
	t.Cleanup(func() { graphBase = old; srv.Close() })

	tid := uuid.New()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "own-"+tid.String()[:8])
	exec(`INSERT INTO meta_channel_routes (external_id, tenant_id) VALUES ($1, $2)`, "PH-"+tid.String()[:8], tid)
	exec(`INSERT INTO meta_channels (tenant_id, kind, external_id, sealed_token, confirmations, waba_id) VALUES ($1, 'whatsapp', $2, '\x00', true, 'WABA')`, tid, "PH-"+tid.String()[:8])
	exec(`INSERT INTO store_settings (tenant_id, wa_messages) VALUES ($1, '{"own":["order_shipped"],"freeText":false}')`, tid)
	exec(`INSERT INTO wa_own_templates (tenant_id, key, body, version) VALUES ($1, 'order_shipped', 'طلبك {order} اتشحن مع {carrier} تمام.', 2)`, tid)
	exec(`INSERT INTO wa_templates (tenant_id, waba_id, name, status) VALUES ($1, 'WABA', 'coco_order_shipped', 'APPROVED'), ($1, 'WABA', 'coco_m_order_shipped_v2', 'PENDING')`, tid)

	data, _ := json.Marshal(OutboxData{Key: "order_shipped", Values: map[string]string{
		"name": "أحمد", "order": "OR-1", "store": "متجر", "carrier": "بوسطة", "tracking": "B-1", "rest": "10 ج.م", "link": "tok",
	}})
	send := func() string {
		t.Helper()
		sent = ""
		if err := s.sendTemplate(ctx, tid, "201000000000", data); err != nil {
			t.Fatal(err)
		}
		return sent
	}
	if got := send(); got != "coco_order_shipped" {
		t.Fatalf("pending own wording: sent %q, want the fixed text", got)
	}
	exec(`UPDATE wa_templates SET status = 'APPROVED' WHERE tenant_id = $1 AND name = 'coco_m_order_shipped_v2'`, tid)
	if got := send(); got != "coco_m_order_shipped_v2" {
		t.Fatalf("approved own wording: sent %q", got)
	}
	exec(`UPDATE wa_own_templates SET body = '' WHERE tenant_id = $1`, tid) // deleted wording
	if got := send(); got != "coco_order_shipped" {
		t.Fatalf("deleted wording: sent %q", got)
	}
	exec(`UPDATE store_settings SET wa_messages = '{"own":[]}' WHERE tenant_id = $1`, tid)
	if got := send(); got != "coco_order_shipped" {
		t.Fatalf("not chosen: sent %q", got)
	}
}
