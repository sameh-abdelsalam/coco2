package numbers

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

// Every record gets its number in the one system when it is added: the store's owner EM-101,
// customers CU-1001, refusal, return and exchange cases each on their own count, and CL and TR
// from Next.
func TestNumbersAreGivenOnInsert(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "store-"+suffix, "المالك", "", "owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	if u.Number != "EM-101" {
		t.Fatalf("owner number %q, want EM-101", u.Number)
	}
	tid := u.TenantID
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		var a, b string
		if err := tx.QueryRow(ctx, `INSERT INTO customers (tenant_id, name, phone, governorate, address) VALUES ($1, 'منى', '01012345678', '', '') RETURNING number`, tid).Scan(&a); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `INSERT INTO customers (tenant_id, name, phone, governorate, address) VALUES ($1, 'سارة', '01112345678', '', '') RETURNING number`, tid).Scan(&b); err != nil {
			return err
		}
		if a != "CU-1001" || b != "CU-1002" {
			t.Errorf("customers %q %q", a, b)
		}
		cl, err := Next(ctx, tx, tid, Remittance)
		if err != nil {
			return err
		}
		tr, err := Next(ctx, tx, tid, Transfer)
		if err != nil {
			return err
		}
		if cl != "CL-1001" || tr != "TR-1001" {
			t.Errorf("CL %q TR %q", cl, tr)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
