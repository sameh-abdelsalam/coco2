package metachannels

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
)

// A webhook Meta sends twice gives one message; a message for an unknown page is dropped.
func TestProcessStoresOnceAndOnlyForKnownChannels(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	ext := "PAGE-" + tid.String()[:8]
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "mc-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO meta_channel_routes (external_id, tenant_id) VALUES ($1, $2)`, ext, tid); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO meta_channels (tenant_id, kind, external_id, sealed_token) VALUES ($1, 'messenger', $2, '\x00')`, tid, ext); err != nil {
		t.Fatal(err)
	}
	body := `{"object":"page","entry":[{"id":"` + ext + `","messaging":[{"sender":{"id":"PSID"},"recipient":{"id":"` + ext +
		`"},"timestamp":1764900000000,"message":{"mid":"mid-` + ext + `","text":"hi"}}]}]}`
	unknown := `{"object":"page","entry":[{"id":"NOPE-` + ext + `","messaging":[{"sender":{"id":"X"},"recipient":{"id":"Y"},"timestamp":1,"message":{"mid":"z","text":"hi"}}]}]}`
	for _, b := range []string{body, body, unknown} {
		if _, err := pool.Exec(ctx, `INSERT INTO meta_inbound (body) VALUES ($1)`, b); err != nil {
			t.Fatal(err)
		}
	}
	for {
		n, err := Process(ctx, pool, nil)
		if err != nil {
			t.Fatal(err)
		}
		if n == 0 {
			break
		}
	}
	var msgs, unread int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM messages WHERE tenant_id = $1`, tid).Scan(&msgs); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT unread FROM conversations WHERE tenant_id = $1`, tid).Scan(&unread); err != nil {
		t.Fatal(err)
	}
	if msgs != 1 || unread != 1 {
		t.Fatalf("messages %d unread %d, want 1 and 1", msgs, unread)
	}

	// Opening the chat reads its notification too, so the bell does not count an answered customer.
	h, err := NewHandler(pool, Config{ServerSecret: "app-secret"})
	if err != nil {
		t.Fatal(err)
	}
	var uid, chat uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO users (tenant_id, name, password_hash, role) VALUES ($1, 'عضو', 'hash', 'owner') RETURNING id`, tid).Scan(&uid); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT id FROM conversations WHERE tenant_id = $1`, tid).Scan(&chat); err != nil {
		t.Fatal(err)
	}
	tok, err := auth.SignJWT("s", auth.Claims{UserID: uid.String(), TenantID: tid.String(), Role: "owner"}, time.Hour, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	r := chi.NewRouter()
	r.With(auth.RequireAuth("s")).Post("/conversations/{id}/read", h.markRead)
	req := httptest.NewRequest(http.MethodPost, "/conversations/"+chat.String()+"/read", nil)
	req.Header.Set("Authorization", "Bearer "+tok)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	var notices, read int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*), COUNT(nr.user_id) FROM notifications n
		LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = $2 WHERE n.tenant_id = $1 AND n.link = '/messages?c=' || $3`, tid, uid, chat.String()).Scan(&notices, &read); err != nil {
		t.Fatal(err)
	}
	if rec.Code != http.StatusNoContent || notices != 1 || read != 1 {
		t.Fatalf("opened chat: %d, notices %d read %d", rec.Code, notices, read)
	}
}

// Messenger marks move sent replies forward up to the watermark and never back.
func TestProcessMovesStatusesForwardOnly(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	ext := "PAGE-" + tid.String()[:8]
	for _, q := range []string{
		`INSERT INTO tenants (id, slug, name) VALUES ($1, 'st-` + tid.String()[:8] + `', 'متجر')`,
		`INSERT INTO meta_channel_routes (external_id, tenant_id) VALUES ('` + ext + `', $1)`,
		`INSERT INTO meta_channels (tenant_id, kind, external_id, sealed_token) VALUES ($1, 'messenger', '` + ext + `', '\x00')`,
	} {
		if _, err := pool.Exec(ctx, q, tid); err != nil {
			t.Fatal(err)
		}
	}
	// A customer message, then the page's reply (echo) one second later.
	in := `{"object":"page","entry":[{"id":"` + ext + `","messaging":[
		{"sender":{"id":"PSID"},"recipient":{"id":"` + ext + `"},"timestamp":1764900000000,"message":{"mid":"a-` + ext + `","text":"hi"}},
		{"sender":{"id":"` + ext + `"},"recipient":{"id":"PSID"},"timestamp":1764900001000,"message":{"mid":"b-` + ext + `","text":"ok","is_echo":true}}]}]}`
	read := `{"object":"page","entry":[{"id":"` + ext + `","messaging":[{"sender":{"id":"PSID"},"read":{"watermark":1764900002000}}]}]}`
	late := `{"object":"page","entry":[{"id":"` + ext + `","messaging":[{"sender":{"id":"PSID"},"delivery":{"watermark":1764900002000}}]}]}`
	for _, b := range []string{in, read, late} {
		if _, err := pool.Exec(ctx, `INSERT INTO meta_inbound (body) VALUES ($1)`, b); err != nil {
			t.Fatal(err)
		}
		if _, err := Process(ctx, pool, nil); err != nil {
			t.Fatal(err)
		}
	}
	var out, in2 string
	if err := pool.QueryRow(ctx, `SELECT status FROM messages WHERE tenant_id = $1 AND direction = 'out'`, tid).Scan(&out); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT status FROM messages WHERE tenant_id = $1 AND direction = 'in'`, tid).Scan(&in2); err != nil {
		t.Fatal(err)
	}
	if out != "read" || in2 != "received" {
		t.Fatalf("reply %q customer message %q, want read and received", out, in2)
	}
}

// A body that failed before waits for the timed pass: wakes must not use up its tries.
func TestWokenPassLeavesFailedBodies(t *testing.T) {
	ctx, pool := context.Background(), testdb.Open(t)
	var id int64
	if err := pool.QueryRow(ctx, `INSERT INTO meta_inbound (body, error) VALUES ('{"object":"page","entry":[]}', 'try 1: x') RETURNING id`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	waiting := func() (w bool) {
		t.Helper()
		if err := pool.QueryRow(ctx, `SELECT processed_at IS NULL FROM meta_inbound WHERE id = $1`, id).Scan(&w); err != nil {
			t.Fatal(err)
		}
		return w
	}
	if _, err := ProcessNew(ctx, pool, nil); err != nil {
		t.Fatal(err)
	}
	if !waiting() {
		t.Fatal("a woken pass tried a body that failed before")
	}
	if _, err := Process(ctx, pool, nil); err != nil {
		t.Fatal(err)
	}
	if waiting() {
		t.Fatal("the timed pass left a failed body")
	}
}

// A tap on a confirmation button never rings; the question typed after it does, once.
func TestTypedMessageAfterButtonRings(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	ext := "PH-" + tid.String()[:8]
	for _, q := range []string{
		`INSERT INTO tenants (id, slug, name) VALUES ($1, 'tb-' || left($1::uuid::text, 8), 'متجر')`,
		`INSERT INTO meta_channel_routes (external_id, tenant_id) VALUES ('` + ext + `', $1)`,
		`INSERT INTO meta_channels (tenant_id, kind, external_id, sealed_token) VALUES ($1, 'whatsapp', '` + ext + `', '\x00')`,
	} {
		if _, err := pool.Exec(ctx, q, tid); err != nil {
			t.Fatal(err)
		}
	}
	at := time.Now().Add(-time.Hour)
	for i, step := range []struct {
		kind string
		want int
	}{{"button", 0}, {"text", 1}, {"text", 1}} {
		m := incoming{channelExternalID: ext, contactID: "201000000001", contactPhone: "201000000001", messageID: ext + strconv.Itoa(i),
			kind: step.kind, text: "x", at: at.Add(time.Duration(i) * time.Minute)}
		if err := saveIncoming(ctx, pool, nil, m); err != nil {
			t.Fatal(err)
		}
		var n int
		if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE tenant_id = $1 AND kind = 'message'`, tid).Scan(&n); err != nil || n != step.want {
			t.Fatalf("step %d (%s): %d notices, want %d (%v)", i, step.kind, n, step.want, err)
		}
	}
	// A Messenger menu tap has no order and no notice of its own: it rings, once.
	for i := range 2 {
		m := incoming{channelExternalID: ext, contactID: "PSID", messageID: ext + "tap" + strconv.Itoa(i), kind: "button", text: "تواصل معنا", at: at}
		if err := saveIncoming(ctx, pool, nil, m); err != nil {
			t.Fatal(err)
		}
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE tenant_id = $1 AND kind = 'message'`, tid).Scan(&n); err != nil || n != 2 {
		t.Fatalf("after two menu taps: %d notices, want 2 (%v)", n, err)
	}
}
