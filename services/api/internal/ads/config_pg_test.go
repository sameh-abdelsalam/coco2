package ads

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/testdb"
)

// A failed read must surface: a store event, a worker round or a platform test that cannot read the
// tracking setting must never silently run on the default rules (tracking off, wrong purchase moment).
func TestLoadConfigPropagatesReadErrors(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ads-"+suffix, "المالك", "", "ads-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if _, err := tx.Exec(ctx, "SELECT set_config('app.current_tenant_id', $1, true)", u.TenantID.String()); err != nil {
		t.Fatal(err)
	}
	canceled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := LoadConfig(canceled, tx, u.TenantID); err == nil {
		t.Fatal("a failed read silently became the default config")
	}
}
