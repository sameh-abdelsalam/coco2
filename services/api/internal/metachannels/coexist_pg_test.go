package metachannels

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"koko/services/api/internal/platform/testdb"
)

// Coexistence: a saved name names the synced chat; old chats come in quietly (no unread, no bell);
// the number leaving CoCo asks for a reconnect once.
func TestCoexistenceSyncAndDisconnect(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	pn, waba := "PN-"+tid.String()[:8], "WABA-"+tid.String()[:8]
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	_, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "co-"+tid.String()[:8])
	must(err)
	_, err = pool.Exec(ctx, `INSERT INTO meta_channel_routes (external_id, tenant_id, waba_id) VALUES ($1, $2, $3)`, pn, tid, waba)
	must(err)
	_, err = pool.Exec(ctx, `INSERT INTO meta_channels (tenant_id, kind, external_id, sealed_token, waba_id) VALUES ($1, 'whatsapp', $2, '\x00', $3)`, tid, pn, waba)
	must(err)

	contacts := `{"object":"whatsapp_business_account","entry":[{"id":"` + waba + `","changes":[{"field":"smb_app_state_sync","value":{
		"metadata":{"phone_number_id":"` + pn + `"},
		"state_sync":[{"type":"contact","action":"add","contact":{"full_name":"منى","phone_number":"201001234567"}}]}}]}]}`
	history := `{"object":"whatsapp_business_account","entry":[{"id":"` + waba + `","changes":[{"field":"history","value":{
		"metadata":{"phone_number_id":"` + pn + `"},
		"history":[{"metadata":{"phase":1,"progress":50},"threads":[{"id":"201001234567","messages":[
			{"from":"201001234567","from_user_id":"EG.1","id":"h1-` + pn + `","timestamp":"1764000000","type":"text","text":{"body":"عايزة أطلب"}},
			{"from":"201110000000","id":"h2-` + pn + `","timestamp":"1764000100","type":"text","text":{"body":"حاضر"}}]}]}]}}]}]}`
	removed := `{"object":"whatsapp_business_account","entry":[{"id":"x","changes":[{"field":"account_update","value":{
		"event":"PARTNER_REMOVED","waba_info":{"waba_id":"` + waba + `"},"disconnection_info":{"reason":"PRIMARY_INACTIVITY"}}}]}]}`
	for _, b := range []string{contacts, history, removed, removed} {
		must(handleBody(ctx, pool, nil, []byte(b)))
	}

	var name string
	var unread, msgs, outs, bells int
	var status string
	must(pool.QueryRow(ctx, `SELECT c.contact_name, c.unread,
		(SELECT count(*) FROM messages m WHERE m.conversation_id = c.id),
		(SELECT count(*) FROM messages m WHERE m.conversation_id = c.id AND m.direction = 'out')
		FROM conversations c JOIN meta_channels ch ON ch.id = c.channel_id WHERE ch.external_id = $1`, pn).Scan(&name, &unread, &msgs, &outs))
	if name != "منى" || unread != 0 || msgs != 2 || outs != 1 {
		t.Fatalf("chat: name %q unread %d messages %d out %d", name, unread, msgs, outs)
	}
	must(pool.QueryRow(ctx, `SELECT status FROM meta_channels WHERE external_id = $1`, pn).Scan(&status))
	must(pool.QueryRow(ctx, `SELECT count(*) FROM notifications WHERE tenant_id = $1`, tid).Scan(&bells))
	if status != "needs_reconnect" || bells != 1 {
		t.Fatalf("status %s, %d notifications (want needs_reconnect, 1)", status, bells)
	}
}
