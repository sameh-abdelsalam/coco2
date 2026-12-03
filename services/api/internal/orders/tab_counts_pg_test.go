package orders

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

// The kept tab counters (migration 0055) always equal a real count, after inserts, status changes,
// a transfer wait, a needs-action reason and deletes.
func TestKeptTabCountsMatchRealCounts(t *testing.T) {
	pool := testdb.Open(t)
	s := NewStore(pool)
	tid := newTenant(t, pool)
	seedFixture(t, s, tid)
	ctx := context.Background()

	err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		steps := []string{
			`UPDATE orders SET status_view = 'cancelled' WHERE tenant_id = $1 AND id IN (SELECT id FROM orders WHERE tenant_id = $1 ORDER BY id LIMIT 5)`,
			`UPDATE orders SET waits_for_transfer = NOT waits_for_transfer WHERE tenant_id = $1 AND id IN (SELECT id FROM orders WHERE tenant_id = $1 ORDER BY id DESC LIMIT 4)`,
			`UPDATE orders SET needs_action_reason = CASE WHEN needs_action_reason = '' THEN 'x' ELSE '' END WHERE tenant_id = $1 AND id IN (SELECT id FROM orders WHERE tenant_id = $1 ORDER BY order_number LIMIT 6)`,
			`UPDATE orders SET customer_name = customer_name || ' ' WHERE tenant_id = $1`,
			`DELETE FROM orders WHERE tenant_id = $1 AND id IN (SELECT id FROM orders WHERE tenant_id = $1 ORDER BY order_number DESC LIMIT 3)`,
		}
		for _, q := range steps {
			if _, err := tx.Exec(ctx, q, tid); err != nil {
				return err
			}
		}
		var mismatches int
		if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM (
			SELECT status_view, waits_for_transfer, needs_action_reason <> '' AS na, COUNT(*) AS n FROM orders WHERE tenant_id = $1 GROUP BY 1, 2, 3
		) real FULL JOIN (SELECT status_view, waits_for_transfer, needs_action AS na, n FROM order_tab_counts WHERE tenant_id = $1 AND n <> 0) kept
		USING (status_view, waits_for_transfer, na) WHERE real.n IS DISTINCT FROM kept.n`, tid).Scan(&mismatches); err != nil {
			return err
		}
		if mismatches != 0 {
			t.Errorf("%d tab counters differ from the real count", mismatches)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
