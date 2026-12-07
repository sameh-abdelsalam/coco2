package collections

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/money"
	"koko/services/api/internal/platform/testdb"
)

// A remittance by hand takes only collected money of one holder, never more than was collected, and
// a line can be remitted once: the second try is refused and writes nothing on the order (2026-12-01).
func TestRemitByHandRules(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "rm-"+suffix, "المالك", "", "rm-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	ids := map[string]string{}
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		for _, r := range []struct{ number, holder, status string }{
			{"OR-1", "بوسطة", "held"},
			{"OR-2", "بوسطة", "held"},
			{"OR-3", "أحمد المندوب", "held"},
			{"OR-4", "بوسطة", "out_for_delivery"},
			{"OR-5", "بوسطة", "held"},
			{"OR-6", "بوسطة", "held"},
		} {
			var id string
			if err := tx.QueryRow(ctx, `INSERT INTO collections (tenant_id, order_number, customer_name, holder, holder_type, amount_piasters, fees_piasters, status)
				VALUES ($1, $2, 'عميل', $3, 'company', 10000, 0, $4) RETURNING id::text`, tid, r.number, r.holder, r.status).Scan(&id); err != nil {
				return err
			}
			ids[r.number] = id
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	s := NewPGStore(pool, nil)
	refused := func(name string, list []string, arrived, fees money.Piasters) {
		t.Helper()
		var re *RemitError
		if err := s.Remit(ctx, tid, list, arrived, fees, "", orders.Actor{}); !errors.As(err, &re) {
			t.Fatalf("%s: want a refusal, got %v", name, err)
		}
	}
	refused("two holders", []string{ids["OR-1"], ids["OR-3"]}, 20000, 0)
	refused("not collected yet", []string{ids["OR-4"]}, 10000, 0)
	refused("more than collected", []string{ids["OR-1"]}, 10001, 0)
	refused("nothing arrived", []string{ids["OR-1"]}, 0, 0)
	status := func(n string) string {
		t.Helper()
		var st string
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT status FROM collections WHERE id = $1::uuid`, ids[n]).Scan(&st)
		}); err != nil {
			t.Fatal(err)
		}
		return st
	}
	if status("OR-1") != "held" || status("OR-3") != "held" {
		t.Fatal("a refused remittance changed a line")
	}
	if err := s.Remit(ctx, tid, []string{ids["OR-1"], ids["OR-2"]}, 19000, 1000, "TR-1", orders.Actor{}); err != nil {
		t.Fatal(err)
	}
	if status("OR-1") != "remitted" || status("OR-2") != "remitted" {
		t.Fatal("the remittance did not close both lines")
	}
	refused("already remitted", []string{ids["OR-1"]}, 10000, 0)
	// A line named twice is one line: the cap and the split see it once (a repeated id used to
	// count the line twice, so a full handover could be refused or mark the line short).
	refused("repeated id over the cap", []string{ids["OR-6"], ids["OR-6"]}, 10001, 0)
	if err := s.Remit(ctx, tid, []string{ids["OR-5"], ids["OR-5"]}, 9000, 1000, "TR-2", orders.Actor{}); err != nil {
		t.Fatal(err)
	}
	if status("OR-5") != "remitted" {
		t.Fatalf("a repeated id split one line's handover in half: %s", status("OR-5"))
	}
}
