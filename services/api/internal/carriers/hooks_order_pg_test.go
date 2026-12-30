package carriers

import (
	"context"
	"errors"
	"net"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/platform/testdb"
)

// A push older than the last recorded one never moves the status back; a poll (our clock) still applies.
func TestLatePushDoesNotMoveStatusBack(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "late-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO carrier_shipments (tenant_id, order_id, carrier, tracking_number, status) VALUES ($1, $2, 'pushy', 'T1', 'created')`, tid, uuid.New()); err != nil {
		t.Fatal(err)
	}
	h := NewHandler(pool, NewRegistry(), nil)
	now := time.Now().UTC()
	status := func() string {
		var s string
		if err := pool.QueryRow(ctx, `SELECT status FROM carrier_shipments WHERE tenant_id = $1 AND tracking_number = 'T1'`, tid).Scan(&s); err != nil {
			t.Fatal(err)
		}
		return s
	}
	told := 0
	h.OnDelivered(func(_ context.Context, _ pgx.Tx, _ uuid.UUID, _, tracking string, _ *money.Piasters) error {
		if tracking == "T1" {
			told++
		}
		return nil
	})
	for range 2 {
		if err := h.recordEvent(ctx, tid, "pushy", "T1", Event{At: now, Status: Delivered}, nil, true); err != nil {
			t.Fatal(err)
		}
	}
	if told != 1 {
		t.Fatalf("the order was told of its delivery %d times, want once", told)
	}
	if err := h.recordEvent(ctx, tid, "pushy", "T1", Event{At: now.Add(-time.Hour), Status: InTransit}, nil, true); err != nil {
		t.Fatal(err)
	}
	if s := status(); s != string(Delivered) {
		t.Fatalf("a late push moved the status back to %s", s)
	}
	if err := h.recordEvent(ctx, tid, "pushy", "T1", Event{At: now.Add(-time.Hour), Status: RTO}, nil, false); err != nil {
		t.Fatal(err)
	}
	if s := status(); s != string(RTO) {
		t.Fatalf("a poll must apply whatever the clock, got %s", s)
	}
	// A poll's amount is what we asked for, never proof of cash.
	h.OnDelivered(func(_ context.Context, _ pgx.Tx, _ uuid.UUID, _, _ string, collected *money.Piasters) error {
		if collected != nil {
			t.Errorf("a poll told the order of %d collected", *collected)
		}
		return nil
	})
	cash := money.Piasters(25000)
	if err := h.recordEvent(ctx, tid, "pushy", "T1", Event{At: now, Status: Delivered}, &cash, false); err != nil {
		t.Fatal(err)
	}
	// The push that follows the poll carries the cash the courier took: the order hears of it.
	var paid money.Piasters
	h.OnDelivered(func(_ context.Context, _ pgx.Tx, _ uuid.UUID, _, _ string, collected *money.Piasters) error {
		paid = *collected
		return nil
	})
	if err := h.recordEvent(ctx, tid, "pushy", "T1", Event{At: now, Status: Delivered}, &cash, true); err != nil || paid != cash {
		t.Fatalf("a push after the poll: %v, paid %d", err, paid)
	}
}

// The COD receivable follows the order's due amount even when the company echoes no COD, and a
// label/cancel lookup only finds this store's own shipment in the named status.
func TestSaveShipmentKeepsExpectedCOD(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid, oid := uuid.New(), uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "cod-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return saveShipment(ctx, tx, tid, "bosta", oid.String(), Shipment{TrackingNumber: "T9", Status: Created}, 75000)
	})
	if err != nil {
		t.Fatal(err)
	}
	var expected int64
	if err := pool.QueryRow(ctx, `SELECT expected_cod_piasters FROM cod_receivables WHERE tenant_id = $1`, tid).Scan(&expected); err != nil || expected != 75000 {
		t.Fatalf("expected COD = %d, %v", expected, err)
	}
	h := NewHandler(pool, NewRegistry(), nil)
	if !h.ownsShipment(ctx, tid, "bosta", "T9", string(Created)) || h.ownsShipment(ctx, tid, "bosta", "T9", string(Delivered)) || h.ownsShipment(ctx, uuid.New(), "bosta", "T9", "") {
		t.Fatal("ownsShipment must match tenant, carrier, tracking and status")
	}
}

// One shipment attempt per order: a second request waits, a lost answer asks the merchant to check
// before another one is sent, and a refused call leaves the order free.
func TestShipAttempts(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid, oid := uuid.New(), uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "try-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	h := NewHandler(pool, NewRegistry(), nil)
	claim := func(checked bool, want error) {
		t.Helper()
		if _, err := h.claim(ctx, tid, oid.String(), "pushy", checked); !errors.Is(err, want) {
			t.Fatalf("claim(checked=%v) = %v, want %v", checked, err, want)
		}
	}
	release := func(unsure bool) {
		t.Helper()
		if err := h.release(ctx, tid, oid.String(), unsure); err != nil {
			t.Fatal(err)
		}
	}
	claim(false, nil)
	claim(true, errShipping) // a running one is never skipped, even when the merchant says checked
	release(false)           // the company refused
	claim(false, nil)
	release(true) // the answer was lost
	claim(false, errUnsure)
	if have, _ := h.claim(ctx, tid, oid.String(), "another", false); have.carrier != "pushy" {
		t.Fatalf("the company of the lost answer is not named: %+v", have)
	}
	claim(true, nil)
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if err := saveShipment(ctx, tx, tid, "pushy", oid.String(), Shipment{TrackingNumber: "T9", Status: Created}, 0); err != nil {
			return err
		}
		return endAttempt(ctx, tx, tid, oid.String())
	}); err != nil {
		t.Fatal(err)
	}
	if have, err := h.claim(ctx, tid, oid.String(), "pushy", false); err != nil || have.tracking != "T9" {
		t.Fatalf("the saved shipment was not found: %+v %v", have, err)
	}
	if answerLost(errors.Join(errNotSent, context.DeadlineExceeded)) || !answerLost(errNoNumber) {
		t.Fatal("answerLost: not sent, or no number")
	}
	if answerLost(ErrRejected) || answerLost(&net.OpError{Op: "dial", Err: errors.New("refused")}) || !answerLost(context.DeadlineExceeded) {
		t.Fatal("answerLost")
	}
}

// Refused keys are told once until the account is connected again.
func TestReconnectIsToldOnce(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "rec-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	sealer, err := NewSealer("0123456789abcdef0123456789abcdef")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, sealer)
	told := func() (n int) {
		t.Helper()
		if err := s.MarkReconnect(ctx, tid, "bosta", "بوسطة", "prod"); err != nil {
			t.Fatal(err)
		}
		_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE tenant_id = $1 AND kind = 'carrier_link'`, tid).Scan(&n)
		return n
	}
	if told() != 0 {
		t.Fatal("a company that is not connected was reported")
	}
	for want := 1; want <= 2; want++ {
		if err := s.Save(ctx, tid, "bosta", "prod", map[string]string{"apiKey": "k"}); err != nil {
			t.Fatal(err)
		}
		for try := 1; try <= 2; try++ {
			if n := told(); n != want {
				t.Fatalf("connection %d, refusal %d: %d notifications, want %d", want, try, n, want)
			}
		}
	}
	if err := s.MarkWorking(ctx, tid, "bosta", "prod"); err != nil {
		t.Fatal(err)
	}
	if told() != 3 {
		t.Fatal("a stop after the link worked again was not told")
	}
}

// The push after a poll saw the delivery records the cash the courier took, not what was asked.
func TestPushAfterPollRecordsTheCash(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "cash-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return saveShipment(ctx, tx, tid, "bosta", uuid.NewString(), Shipment{TrackingNumber: "T5", Status: Created}, 75000)
	}); err != nil {
		t.Fatal(err)
	}
	h := NewHandler(pool, NewRegistry(), nil)
	h.OnDelivered(func(context.Context, pgx.Tx, uuid.UUID, string, string, *money.Piasters) error { return nil })
	asked, cash := money.Piasters(75000), money.Piasters(70000)
	for _, x := range []struct {
		amount *money.Piasters
		push   bool
		want   int64
	}{{&asked, false, 75000}, {&cash, true, 70000}} {
		if err := h.recordEvent(ctx, tid, "bosta", "T5", Event{At: time.Now().UTC(), Status: Delivered}, x.amount, x.push); err != nil {
			t.Fatal(err)
		}
		var got int64
		if err := pool.QueryRow(ctx, `SELECT collected_piasters FROM cod_receivables WHERE tenant_id = $1 AND status = 'collected'`, tid).Scan(&got); err != nil || got != x.want {
			t.Fatalf("push %v: collected %d %v, want %d", x.push, got, err, x.want)
		}
	}
}

// 200 shipments of a company no longer connected used to stand in front of every other company's
// for ever.
func TestPollerSkipsADisconnectedCompany(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO tenants (id, slug, name) VALUES ($1, $2, 'متجر')`, tid, "poll-"+tid.String()[:8]); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO carrier_shipments (tenant_id, order_id, carrier, tracking_number, status, updated_at)
		SELECT $1::uuid, gen_random_uuid(), 'gone', 'G' || n, 'in_transit', NOW() - INTERVAL '3 hours' FROM generate_series(1, 200) n
		UNION ALL SELECT $1::uuid, gen_random_uuid(), 'polly', 'P1', 'in_transit', NOW() - INTERVAL '2 hours'`, tid); err != nil {
		t.Fatal(err)
	}
	sealer, err := NewSealer("0123456789abcdef0123456789abcdef")
	if err != nil {
		t.Fatal(err)
	}
	store := NewStore(pool, sealer)
	if err := store.Save(ctx, tid, "polly", "prod", Credentials{"apiKey": "good"}); err != nil {
		t.Fatal(err)
	}
	c := newStub("polly", false)
	c.status["P1"] = OutForDelivery
	if err := NewPoller(NewHandler(pool, NewRegistry(c), store)).pollTenant(ctx, tid); err != nil {
		t.Fatal(err)
	}
	var status string
	if err := pool.QueryRow(ctx, `SELECT status FROM carrier_shipments WHERE tenant_id = $1 AND carrier = 'polly'`, tid).Scan(&status); err != nil || status != string(OutForDelivery) {
		t.Fatalf("status %q %v", status, err)
	}
}
