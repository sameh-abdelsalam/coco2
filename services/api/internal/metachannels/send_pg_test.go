package metachannels

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/platform/testdb"
)

// queueReply makes a store with one Messenger chat and one queued reply, as the reply route does.
func queueReply(t *testing.T, pool *pgxpool.Pool, s *Sender) (tid, msgID, channelID uuid.UUID) {
	t.Helper()
	ctx := context.Background()
	tid = uuid.New()
	ext := "PAGE-" + tid.String()[:8]
	sealed, err := s.seal.seal(tid, ext, "PAGE-TOKEN")
	if err != nil {
		t.Fatal(err)
	}
	must := func(err error) {
		if err != nil {
			t.Fatal(err)
		}
	}
	var convID uuid.UUID
	_, err = pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "ms-"+tid.String()[:8])
	must(err)
	_, err = pool.Exec(ctx, `INSERT INTO meta_channel_routes (external_id, tenant_id) VALUES ($1, $2)`, ext, tid)
	must(err)
	must(pool.QueryRow(ctx, `INSERT INTO meta_channels (tenant_id, kind, external_id, sealed_token)
		VALUES ($1, 'messenger', $2, $3) RETURNING id`, tid, ext, sealed).Scan(&channelID))
	must(pool.QueryRow(ctx, `INSERT INTO conversations (tenant_id, channel_id, contact_external_id, last_customer_message_at)
		VALUES ($1, $2, 'PSID', NOW()) RETURNING id`, tid, channelID).Scan(&convID))
	must(pool.QueryRow(ctx, `INSERT INTO messages (tenant_id, conversation_id, channel_id, external_id, direction, text, status)
		VALUES ($1, $2, $3, 'local:1', 'out', 'hi', 'queued') RETURNING id`, tid, convID, channelID).Scan(&msgID))
	_, err = pool.Exec(ctx, `INSERT INTO meta_outbox (message_id, tenant_id) VALUES ($1, $2)`, msgID, tid)
	must(err)
	return tid, msgID, channelID
}

func fakeGraph(t *testing.T, status int, body string, seen *string) {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// The token must come in the header; seen shows it as access_token=... for the checks.
		if r.URL.Query().Has("access_token") {
			t.Errorf("token in the URL: %s", r.URL.RawQuery)
		}
		*seen = r.URL.Path + "?" + r.URL.RawQuery + "&access_token=" + strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	old := graphBase
	graphBase = srv.URL
	t.Cleanup(func() { graphBase = old; srv.Close() })
}

func TestSendDueSendsWithTheChannelToken(t *testing.T) {
	pool := testdb.Open(t)
	s, _ := NewSender(pool, "app-secret", "")
	var seen string
	fakeGraph(t, 200, `{"message_id":"mid.sent"}`, &seen)
	_, msgID, _ := queueReply(t, pool, s)
	if _, err := s.SendDue(context.Background()); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(seen, "/me/messages?") || !strings.Contains(seen, "access_token=PAGE-TOKEN") {
		t.Fatalf("called %q", seen)
	}
	var status, ext string
	var queued int
	ctx := context.Background()
	if err := pool.QueryRow(ctx, `SELECT status, external_id FROM messages WHERE id = $1`, msgID).Scan(&status, &ext); err != nil {
		t.Fatal(err)
	}
	_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM meta_outbox WHERE message_id = $1`, msgID).Scan(&queued)
	if status != "sent" || ext != "mid.sent" || queued != 0 {
		t.Fatalf("status %s ext %s queued %d", status, ext, queued)
	}
}

func TestSendDueRevokedTokenAsksToReconnect(t *testing.T) {
	pool := testdb.Open(t)
	s, _ := NewSender(pool, "app-secret", "")
	var seen string
	fakeGraph(t, 400, `{"error":{"code":190,"message":"expired"}}`, &seen)
	_, msgID, channelID := queueReply(t, pool, s)
	if _, err := s.SendDue(context.Background()); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	var status, chStatus string
	if err := pool.QueryRow(ctx, `SELECT status FROM messages WHERE id = $1`, msgID).Scan(&status); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT status FROM meta_channels WHERE id = $1`, channelID).Scan(&chStatus); err != nil {
		t.Fatal(err)
	}
	if status != "failed" || chStatus != "needs_reconnect" {
		t.Fatalf("message %s channel %s", status, chStatus)
	}
}

// Connecting pages stores each page and its Instagram account with sealed tokens; a page another
// store already connected is refused.
func TestConnectPagesSavesAndRefusesAnotherStoresPage(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	h, err := NewHandler(pool, Config{ServerSecret: "app-secret"})
	if err != nil {
		t.Fatal(err)
	}
	page := "P-" + uuid.NewString()[:8]
	var seen string
	fakeGraph(t, 200, `{"data":[{"id":"`+page+`","name":"Shop","access_token":"PT","instagram_business_account":{"id":"IG-`+page+`","username":"shop"}}]}`, &seen)
	stores := []uuid.UUID{uuid.New(), uuid.New()}
	for _, tid := range stores {
		if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "cp-"+tid.String()[:8]); err != nil {
			t.Fatal(err)
		}
	}
	if err := h.connectPages(ctx, stores[0], "UT"); err != nil {
		t.Fatal(err)
	}
	var n int
	var sealed []byte
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM meta_channels WHERE tenant_id = $1`, stores[0]).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT sealed_token FROM meta_channels WHERE external_id = $1`, page).Scan(&sealed); err != nil {
		t.Fatal(err)
	}
	if tok, err := h.seal.open(stores[0], page, sealed); n != 2 || err != nil || tok != "PT" {
		t.Fatalf("channels %d token %q %v", n, tok, err)
	}
	if err := h.connectPages(ctx, stores[1], "UT"); !errors.Is(err, errTakenByOther) {
		t.Fatalf("another store's page: %v", err)
	}
}

// WhatsApp replies go out with CoCo's permanent system token, never the merchant's 60-day one.
func TestSendDueWhatsAppUsesSystemToken(t *testing.T) {
	pool := testdb.Open(t)
	s, _ := NewSender(pool, "app-secret", "SYS-TOKEN")
	var seen string
	fakeGraph(t, 200, `{"messages":[{"id":"wamid.1"}]}`, &seen)
	_, msgID, channelID := queueReply(t, pool, s)
	ctx := context.Background()
	if _, err := pool.Exec(ctx, `UPDATE meta_channels SET kind = 'whatsapp' WHERE id = $1`, channelID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SendDue(ctx); err != nil {
		t.Fatal(err)
	}
	var status string
	if err := pool.QueryRow(ctx, `SELECT status FROM messages WHERE id = $1`, msgID).Scan(&status); err != nil {
		t.Fatal(err)
	}
	if status != "sent" || !strings.Contains(seen, "/messages?") || !strings.Contains(seen, "access_token=SYS-TOKEN") {
		t.Fatalf("status %s called %q", status, seen)
	}
}

// A Messenger contact without a name gets it from Graph with the page token.
func TestContactNameFromGraph(t *testing.T) {
	pool := testdb.Open(t)
	s, _ := NewSender(pool, "app-secret", "")
	var seen string
	fakeGraph(t, 200, `{"name":"Mona Ali"}`, &seen)
	tid, _, channelID := queueReply(t, pool, s)
	var ext string
	if err := pool.QueryRow(context.Background(), `SELECT external_id FROM meta_channels WHERE id = $1`, channelID).Scan(&ext); err != nil {
		t.Fatal(err)
	}
	if got := s.contactName(context.Background(), tid, ext, "NEW-PSID"); got != "Mona Ali" || !strings.Contains(seen, "access_token=PAGE-TOKEN") {
		t.Fatalf("name %q called %q", got, seen)
	}
}

// Meta's final refusal of a WhatsApp reply is told at once with its reason; a passing error is tried
// again, and once given up never says it will be.
func TestWhatsAppReplyRefusals(t *testing.T) {
	pool := testdb.Open(t)
	s, _ := NewSender(pool, "app-secret", "SYS-TOKEN")
	ctx := context.Background()
	for _, x := range []struct{ code, tries, queued int }{{131026, 0, 0}, {200, 0, 1}, {131016, 0, 1}, {131016, maxAttempts - 1, 0}} {
		var seen string
		fakeGraph(t, 400, `{"error":{"code":`+strconv.Itoa(x.code)+`,"message":"x"}}`, &seen)
		_, msgID, channelID := queueReply(t, pool, s)
		if _, err := pool.Exec(ctx, `UPDATE meta_channels SET kind = 'whatsapp' WHERE id = $1`, channelID); err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, `UPDATE meta_outbox SET attempts = $2 WHERE message_id = $1`, msgID, x.tries); err != nil {
			t.Fatal(err)
		}
		if _, err := s.SendDue(ctx); err != nil {
			t.Fatal(err)
		}
		var reason string
		var queued int
		if err := pool.QueryRow(ctx, `SELECT error, (SELECT COUNT(*) FROM meta_outbox WHERE message_id = $1) FROM messages WHERE id = $1`, msgID).Scan(&reason, &queued); err != nil {
			t.Fatal(err)
		}
		if queued != x.queued || (x.code == 131026 && reason != metaFails[131026].reason) || strings.Contains(reason, "تلقائيًا") || (queued == 0) != (reason != "") {
			t.Fatalf("%+v: queued %d reason %q", x, queued, reason)
		}
	}
}

// Two quick replies reach the customer in the order they were written.
func TestRepliesKeepTheirOrder(t *testing.T) {
	pool := testdb.Open(t)
	s, _ := NewSender(pool, "app-secret", "")
	ctx := context.Background()
	var sent []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var b struct {
			Message struct{ Text string } `json:"message"`
		}
		_ = json.NewDecoder(r.Body).Decode(&b)
		sent = append(sent, b.Message.Text)
		_, _ = w.Write([]byte(`{"message_id":"mid.` + uuid.NewString() + `"}`))
	}))
	old := graphBase
	graphBase = srv.URL
	t.Cleanup(func() { graphBase = old; srv.Close() })
	tid, last, channelID := queueReply(t, pool, s) // "hi", written last
	for i, text := range []string{"second", "first"} {
		var id uuid.UUID
		if err := pool.QueryRow(ctx, `INSERT INTO messages (tenant_id, conversation_id, channel_id, external_id, direction, text, status)
			SELECT $1, conversation_id, $2, $3, 'out', $4, 'queued' FROM messages WHERE id = $5 RETURNING id`, tid, channelID, "local:"+text, text, last).Scan(&id); err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, `INSERT INTO meta_outbox (message_id, tenant_id, next_try_at) VALUES ($1, $2, NOW() - make_interval(secs => $3))`, id, tid, float64(10*(i+1))); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.SendDue(ctx); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(sent, " "); got != "first second hi" {
		t.Fatalf("sent %q", got)
	}
}
