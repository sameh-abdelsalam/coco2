package metachannels

import (
	"context"
	"testing"

	"github.com/google/uuid"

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
