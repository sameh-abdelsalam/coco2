package billing

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
	"coco/services/api/internal/storekeys"
)

func lockStore(t *testing.T, pool *pgxpool.Pool) auth.User {
	t.Helper()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(context.Background(), "متجر "+suffix, "lock-"+suffix, "المالك", "", "lock-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	return u
}

func endedAgo(t *testing.T, pool *pgxpool.Pool, tid uuid.UUID, ago string) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `UPDATE tenants SET paid_until = NOW() - INTERVAL '`+ago+`' WHERE id = $1`, tid); err != nil {
		t.Fatal(err)
	}
}

func addPayment(t *testing.T, pool *pgxpool.Pool, tid uuid.UUID, status string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	if err := db.WithTenantTx(context.Background(), pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `INSERT INTO subscription_payments (tenant_id, amount_piasters, months, method, mobile, status, paid_at)
			VALUES ($1, 100, 3, 'card', '01000000000', $2, CASE WHEN $2 = 'paid' THEN NOW() END) RETURNING id`, tid, status).Scan(&id)
	}); err != nil {
		t.Fatal(err)
	}
	return id
}

// The whole path (owner 2026-12-11): the free week ends, the dashboard and the store stop, a payment
// opens both again at once.
func TestTrialStopPayReopens(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	u := lockStore(t, pool)
	as := auth.NewPGStore(pool)
	keys := storekeys.NewStore(pool)
	var slug string
	if err := pool.QueryRow(ctx, `SELECT slug FROM tenants WHERE id = $1`, u.TenantID).Scan(&slug); err != nil {
		t.Fatal(err)
	}
	if _, err := keys.BySlug(ctx, slug); err != nil {
		t.Fatalf("free week store: %v", err)
	}
	endedAgo(t, pool, u.TenantID, "1 minute")
	if _, err := as.PermissionsOf(ctx, u.TenantID, u.ID); !errors.Is(err, auth.ErrSubscriptionEnded) {
		t.Fatalf("dashboard after the end: %v", err)
	}
	if _, err := keys.BySlug(ctx, slug); !errors.Is(err, storekeys.ErrStorePaused) {
		t.Fatalf("store after the end: %v", err)
	}
	s := NewStore(pool, DefaultPrice)
	if err := s.MarkPaid(ctx, u.TenantID, addPayment(t, pool, u.TenantID, "pending"), 100, "ref", "card"); err != nil {
		t.Fatal(err)
	}
	if _, err := as.PermissionsOf(ctx, u.TenantID, u.ID); err != nil {
		t.Fatalf("dashboard after paying: %v", err)
	}
	if _, err := keys.BySlug(ctx, slug); err != nil {
		t.Fatalf("store after paying: %v", err)
	}
}

// A stop by the platform says so and never that the free week ended (owner, 2026-12-14); a restart long
// after the end asks for the payment, and the store is not deleted.
func TestPlatformStopIsNotTrialEnd(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	u := lockStore(t, pool)
	as, s := auth.NewPGStore(pool), NewStore(pool, DefaultPrice)
	before, _, _, err := as.SubscriptionOf(ctx, u.TenantID)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.SetStoreStatus(ctx, u.TenantID, "suspended"); err != nil {
		t.Fatal(err)
	}
	until, trial, suspended, err := as.SubscriptionOf(ctx, u.TenantID)
	if err != nil || !suspended || !trial || !until.Equal(*before) {
		t.Fatalf("stopped: until %v trial %v suspended %v, %v", until, trial, suspended, err)
	}
	if err := s.SetStoreStatus(ctx, u.TenantID, "active"); err != nil {
		t.Fatal(err)
	}
	if _, err := as.PermissionsOf(ctx, u.TenantID, u.ID); err != nil {
		t.Fatalf("restarted inside the free week: %v", err)
	}
	if err := s.SetStoreStatus(ctx, u.TenantID, "suspended"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE tenants SET created_at = NOW() - INTERVAL '60 days', paid_until = NOW() - INTERVAL '53 days' WHERE id = $1`, u.TenantID); err != nil {
		t.Fatal(err)
	}
	if err := s.SetStoreStatus(ctx, u.TenantID, "active"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.PurgeStores(ctx, nil); err != nil {
		t.Fatal(err)
	}
	if _, trial, suspended, err := as.SubscriptionOf(ctx, u.TenantID); err != nil || !trial || suspended {
		t.Fatalf("restarted after the end: trial %v suspended %v, %v", trial, suspended, err)
	}
	if _, err := as.PermissionsOf(ctx, u.TenantID, u.ID); !errors.Is(err, auth.ErrSubscriptionEnded) {
		t.Fatalf("restarted after the end: %v", err)
	}
}

type memDeleter struct{ keys []string }

func (m *memDeleter) Delete(_ context.Context, key string) error {
	m.keys = append(m.keys, key)
	return nil
}

// A never-paid store is deleted 30 days after closing with its images; one that paid before is kept to 90.
func TestPurgeStores(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	trial, paid := lockStore(t, pool), lockStore(t, pool)
	endedAgo(t, pool, trial.TenantID, "34 days")
	endedAgo(t, pool, paid.TenantID, "34 days")
	addPayment(t, pool, paid.TenantID, "paid")
	endedAgo(t, pool, paid.TenantID, "34 days")
	if err := db.WithTenantTx(ctx, pool, trial.TenantID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO uploaded_images (tenant_id, key, thumb_key) VALUES ($1, 'k-l.webp', 'k-s.webp')`, trial.TenantID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	images := &memDeleter{}
	count := func(tid uuid.UUID) (n int) {
		_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM tenants WHERE id = $1`, tid).Scan(&n)
		return n
	}
	// What the store keeps on the CoCo Pay server goes with it; while that server is down the store waits.
	s := NewStore(pool, DefaultPrice)
	s.OnDelete(func(context.Context, uuid.UUID) error { return errors.New("down") })
	if _, err := s.PurgeStores(ctx, images); err == nil || count(trial.TenantID) != 1 || len(images.keys) != 0 {
		t.Fatalf("deleted without CoCo Pay: %v, %d images", err, len(images.keys))
	}
	told := map[uuid.UUID]bool{}
	s.OnDelete(func(_ context.Context, tid uuid.UUID) error { told[tid] = true; return nil })
	if _, err := s.PurgeStores(ctx, images); err != nil {
		t.Fatal(err)
	}
	if !told[trial.TenantID] || told[paid.TenantID] {
		t.Fatalf("CoCo Pay told about %v", told)
	}
	if count(trial.TenantID) != 0 || count(paid.TenantID) != 1 {
		t.Fatalf("trial left %d, paid left %d", count(trial.TenantID), count(paid.TenantID))
	}
	if len(images.keys) != 2 {
		t.Fatalf("images deleted: %v", images.keys)
	}
}
