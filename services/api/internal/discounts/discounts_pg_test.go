package discounts

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/money"
	"koko/services/api/internal/platform/testdb"
)

// Tests against a real PostgreSQL (GitHub Actions). Skipped without TEST_DATABASE_URL.

func newDiscountTenant(t *testing.T, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(context.Background(), "متجر "+suffix, "disc-"+suffix,
		"المالك", "", "disc-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatalf("register tenant: %v", err)
	}
	return u.TenantID
}

// A code typed with spaces or small letters is the same code everywhere: the use inside an order's
// transaction must find the row the checkout and the dashboard found.
func TestUseInTxNormalizesTheCode(t *testing.T) {
	pool := testdb.Open(t)
	tid := newDiscountTenant(t, pool)
	store := NewPGStore(pool)
	if _, err := store.Create(context.Background(), tid, Discount{Code: "SAVE10", Type: "percent", Value: 1000, Active: true}); err != nil {
		t.Fatal(err)
	}

	var amount money.Piasters
	err := db.WithTenantTx(context.Background(), pool, tid, func(tx pgx.Tx) error {
		var blocked string
		var err error
		amount, blocked, err = UseInTx(context.Background(), tx, tid, " save10 ", money.FromEGP(600), "2026-12-02")
		if err != nil {
			return err
		}
		if blocked != "" {
			t.Fatalf("the code was refused: %s", blocked)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if amount != money.FromEGP(60) {
		t.Fatalf("discount amount = %v, want 60 EGP", amount)
	}
	d, ok, err := store.FindByCode(context.Background(), tid, "save10")
	if err != nil {
		t.Fatal(err)
	}
	if !ok || d.Used != 1 {
		t.Fatalf("the use was not counted: ok %v used %d", ok, d.Used)
	}
}

// A failed read must surface: a cart whose coupon cannot be read must fail, not tell the customer
// their code is wrong (the same rule as orders.LoadPrepay).
func TestFindByCodePropagatesReadErrors(t *testing.T) {
	pool := testdb.Open(t)
	tid := newDiscountTenant(t, pool)
	canceled, cancel := context.WithCancel(context.Background())
	cancel()
	if _, _, err := NewPGStore(pool).FindByCode(canceled, tid, "SAVE10"); err == nil {
		t.Fatal("a failed read silently became a missing code")
	}
	// A code the store does not have is an answer, not an error: the cart tells the customer.
	if _, ok, err := NewPGStore(pool).FindByCode(context.Background(), tid, "NO-SUCH-CODE"); err != nil || ok {
		t.Fatalf("a missing code must be (false, nil), got ok %v err %v", ok, err)
	}
}

// Get is the one-row read the update handler validates against.
func TestGet(t *testing.T) {
	pool := testdb.Open(t)
	tid := newDiscountTenant(t, pool)
	store := NewPGStore(pool)
	maxUses := 3
	d, err := store.Create(context.Background(), tid, Discount{Code: "EID", Type: "fixed", Value: money.FromEGP(50), Active: true, MaxUses: &maxUses})
	if err != nil {
		t.Fatal(err)
	}
	got, err := store.Get(context.Background(), tid, d.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Code != "EID" || got.Used != 0 || *got.MaxUses != 3 {
		t.Fatalf("Get = %+v", got)
	}
	if _, err := store.Get(context.Background(), tid, uuid.NewString()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("a missing row must be ErrNotFound, got %v", err)
	}
}
