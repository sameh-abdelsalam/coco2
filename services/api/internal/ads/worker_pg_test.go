package ads

import (
	"context"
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
