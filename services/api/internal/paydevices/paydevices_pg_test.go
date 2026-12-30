package paydevices

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// A phone's key names the user who registered it, keeps working while the phone is in use, and
// stops when the owner revokes it or after 60 silent days; a tampered key or another store's id never passes.
func TestDeviceKeyLifecycle(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "store-"+suffix, "المالك", "", "owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool)

	d, key, err := s.Register(ctx, u.TenantID, u.ID, "Pixel 8")
	if err != nil || !strings.HasPrefix(key, "kd1."+u.TenantID.String()+"."+d.ID.String()+".") {
		t.Fatalf("register: %v %q", err, key)
	}
	c, err := s.VerifyDevice(ctx, key)
	if err != nil || c.UserID != u.ID.String() || c.TenantID != u.TenantID.String() || c.Role != "owner" || c.DeviceID != d.ID.String() {
		t.Fatalf("verify: %+v %v", c, err)
	}
	if _, err := s.VerifyDevice(ctx, key[:len(key)-2]+"xx"); !errors.Is(err, auth.ErrDeviceRevoked) {
		t.Fatalf("tampered key passed: %v", err)
	}
	other := strings.Replace(key, u.TenantID.String(), uuid.NewString(), 1)
	if _, err := s.VerifyDevice(ctx, other); !errors.Is(err, auth.ErrDeviceRevoked) {
		t.Fatalf("key with another store passed: %v", err)
	}
	list, err := s.List(ctx, u.TenantID)
	if err != nil || len(list) != 1 || list[0].Name != "Pixel 8" || list[0].LastSeenAt == nil {
		t.Fatalf("list: %+v %v", list, err)
	}
	silent := func(days int) {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `UPDATE pay_devices SET last_seen_at = NOW() - make_interval(days => $2) WHERE id = $1`, d.ID, days)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	silent(61)
	if _, err := s.VerifyDevice(ctx, key); !errors.Is(err, auth.ErrDeviceRevoked) {
		t.Fatalf("a phone silent for 61 days still passes: %v", err)
	}
	silent(1)
	if _, err := s.VerifyDevice(ctx, key); err != nil {
		t.Fatalf("a phone in use was stopped: %v", err)
	}
	// A phone that was set up and went silent is told once per silence.
	told := func() (n int) {
		t.Helper()
		if err := tellSilent(ctx, pool, u.TenantID); err != nil {
			t.Fatal(err)
		}
		_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE tenant_id = $1 AND kind = 'pay_phone'`, u.TenantID).Scan(&n)
		return n
	}
	silent(2)
	if told() != 0 {
		t.Fatal("a phone never set up was reported")
	}
	if err := db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE pay_devices SET setup_at = NOW() WHERE id = $1`, d.ID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if n := told(); n != 1 {
			t.Fatalf("one silence told %d times, want 1", n)
		}
	}
	silent(1)
	if told() != 2 {
		t.Fatal("a new silence was not told")
	}
	silent(2)
	member := func(active bool) {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `UPDATE users SET active = $2 WHERE id = $1`, u.ID, active)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	member(false)
	if told() != 2 {
		t.Fatal("the phone of a stopped member was reported")
	}
	member(true)
	if _, _, err := s.Register(ctx, u.TenantID, u.ID, "Pixel 9"); err != nil {
		t.Fatal(err)
	}
	if told() != 2 {
		t.Fatal("a phone replaced by a newer one was reported")
	}
	if ok, err := s.Revoke(ctx, u.TenantID, d.ID); !ok || err != nil {
		t.Fatalf("revoke: %v %v", ok, err)
	}
	if _, err := s.VerifyDevice(ctx, key); !errors.Is(err, auth.ErrDeviceRevoked) {
		t.Fatalf("revoked key passed: %v", err)
	}
}

// A phone saves its setup and health; a second phone of the store starts from the first one's
// setup without its SIMs; the list carries the health; receipts answer only known transfers.
func TestDeviceSetupHealthReceipts(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "store-"+suffix, "المالك", "", "owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool)
	first, _, err := s.Register(ctx, u.TenantID, u.ID, "first")
	if err != nil {
		t.Fatal(err)
	}
	second, _, err := s.Register(ctx, u.TenantID, u.ID, "second")
	if err != nil {
		t.Fatal(err)
	}
	if got, from, err := s.loadSetup(ctx, u.TenantID, first.ID); err != nil || from != "" || len(got.Senders) != 0 {
		t.Fatalf("empty setup: %+v %q %v", got, from, err)
	}
	in := Setup{Sims: []json.RawMessage{json.RawMessage(`{"slot":0}`)}, Senders: []string{"VF-Cash"}, Templates: []json.RawMessage{json.RawMessage(`{"id":"t1"}`)}}
	if err := s.saveSetup(ctx, u.TenantID, first.ID, in); err != nil {
		t.Fatal(err)
	}
	if got, from, err := s.loadSetup(ctx, u.TenantID, first.ID); err != nil || from != "phone" || len(got.Sims) != 1 || got.Senders[0] != "VF-Cash" {
		t.Fatalf("own setup: %+v %q %v", got, from, err)
	}
	if got, from, err := s.loadSetup(ctx, u.TenantID, second.ID); err != nil || from != "store" || len(got.Sims) != 0 || len(got.Templates) != 1 {
		t.Fatalf("store setup: %+v %q %v", got, from, err)
	}
	if err := s.saveHealth(ctx, u.TenantID, first.ID, Health{Permissions: map[string]bool{"sms": true}, Waiting: 2, AppVersion: "1.0.0"}); err != nil {
		t.Fatal(err)
	}
	list, err := s.List(ctx, u.TenantID)
	if err != nil {
		t.Fatal(err)
	}
	for _, d := range list {
		var h Health
		_ = json.Unmarshal(d.Health, &h)
		if d.ID == first.ID && (d.HealthAt == nil || d.SetupAt == nil || d.Confirmed || h.Waiting != 2 || !h.Permissions["sms"]) {
			t.Fatalf("list health: %+v", d)
		}
	}
	if got, err := s.receipts(ctx, u.TenantID, []string{uuid.NewString()}); err != nil || len(got) != 0 {
		t.Fatalf("unknown receipts: %+v %v", got, err)
	}
	// A transfer that paid an order marks the store's trial step; one that matched nothing does not.
	if err := db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `WITH o AS (INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone)
				VALUES ($1, 'OR-T1', '2026-12-26', 'عميل', '01012345678') RETURNING id)
			INSERT INTO incoming_transfers (tenant_id, channel, amount_piasters, reference, received_at, order_id) SELECT $1, 'vodafone_cash', 45000, '111222', NOW(), id FROM o`, u.TenantID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if list, err := s.List(ctx, u.TenantID); err != nil || len(list) != 2 || !list[0].Confirmed {
		t.Fatalf("paid transfer not shown: %+v %v", list, err)
	}
	// A revoked phone's templates must not seed its replacement: they decide how wallet
	// messages are read, so a lost phone could otherwise poison the next one's matching.
	if _, err := s.Revoke(ctx, u.TenantID, first.ID); err != nil {
		t.Fatal(err)
	}
	if got, from, err := s.loadSetup(ctx, u.TenantID, second.ID); err != nil || from != "" || len(got.Templates) != 0 {
		t.Fatalf("revoked setup inherited: %+v %q %v", got, from, err)
	}
}
