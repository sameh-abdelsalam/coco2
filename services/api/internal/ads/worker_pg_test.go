package ads

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// An event whose payload this code can no longer parse must fail with the reason in the log, not
// stay pending and be re-claimed every run for ever without a word.
func TestUnparsablePayloadFailsOnce(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ads-"+suffix, "المالك", "", "ads-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO ad_events (tenant_id, platform, event_id, name, payload)
			VALUES ($1, 'meta', 'poison-1', 'Purchase', '{"name":"Purchase","time":"not-a-time"}'::jsonb)`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	w := NewWorker(pool, nil) // nothing is sent: the only event can never be parsed
	if _, err := w.runTenant(ctx, tid, time.Now()); err != nil {
		t.Fatal(err)
	}
	var status, reason string
	var attempts int
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT status, attempts, error FROM ad_events WHERE tenant_id = $1 AND event_id = 'poison-1'`, tid).
			Scan(&status, &attempts, &reason)
	}); err != nil {
		t.Fatal(err)
	}
	if status != "failed" || attempts != 1 || !strings.Contains(reason, "لا يمكن قراءة بيانات الحدث") {
		t.Fatalf("unparsable payload: status %q attempts %d reason %q", status, attempts, reason)
	}
}

// The clean-up takes answered events past 90 days only.
func TestCleanupKeepsWaitingEvents(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "ac-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO ad_events (tenant_id, platform, event_id, name, payload, status, created_at) VALUES
		($1, 'meta', 'old-sent', 'Purchase', '{}', 'sent', NOW() - INTERVAL '91 days'),
		($1, 'meta', 'old-waiting', 'Purchase', '{}', 'pending', NOW() - INTERVAL '91 days'),
		($1, 'meta', 'new-sent', 'Purchase', '{}', 'sent', NOW() - INTERVAL '89 days')`, tid); err != nil {
		t.Fatal(err)
	}
	if err := Cleanup(ctx, pool); err != nil {
		t.Fatal(err)
	}
	var left string
	if err := pool.QueryRow(ctx, `SELECT string_agg(event_id, ',' ORDER BY event_id) FROM ad_events WHERE tenant_id = $1`, tid).Scan(&left); err != nil || left != "new-sent,old-waiting" {
		t.Fatalf("left %q %v", left, err)
	}
}

// Days are Cairo's: an order after midnight there is today's, not yesterday's.
func TestPeriodIsInCairoDays(t *testing.T) {
	from, to, ok := period(httptest.NewRecorder(), httptest.NewRequest("GET", "/?from=2026-12-01&to=2026-12-02", nil))
	if !ok || from.UTC().Format(time.RFC3339) != "2026-11-30T22:00:00Z" || to.Format("2006-01-02") != "2026-12-02" {
		t.Fatalf("%v %v %v", from, to, ok)
	}
}
