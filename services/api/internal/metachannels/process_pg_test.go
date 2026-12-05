package metachannels

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"koko/services/api/internal/platform/testdb"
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
