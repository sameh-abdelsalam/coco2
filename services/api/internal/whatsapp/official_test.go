package whatsapp

import (
	"context"
	"errors"
	"log/slog"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
)

type fakeOfficial struct {
	tenant uuid.UUID
	sent   []string
	fail   bool
	busy   bool // Meta answers a passing error
	slow   time.Duration
}

type busyErr struct{}

func (busyErr) Error() string   { return "busy" }
func (busyErr) Temporary() bool { return true }

func (f *fakeOfficial) SendOutbox(_ context.Context, tid uuid.UUID, kind, _, phone, _ string, _ []byte) (string, error) {
	if tid != f.tenant {
		return "", nil
	}
	time.Sleep(f.slow)
	f.sent = append(f.sent, kind+"|"+phone)
	if f.busy {
		return "", busyErr{}
	}
	if f.fail {
		return "", errors.New("refused")
	}
	return "wamid." + phone, nil
}

// A store that confirms through the official connect sends there, never to CoCo Done, and each
// result is final at once.
func TestDeliverOfficial(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "wo-"+suffix, "المالك", "", "wo-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	ext := "wo-" + suffix
	if _, err := pool.Exec(ctx, `INSERT INTO meta_channel_routes (external_id, tenant_id) VALUES ($1, $2)`, ext, tid); err != nil {
		t.Fatal(err)
	}
	var ok, bad string
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO meta_channels (tenant_id, kind, external_id, sealed_token, confirmations) VALUES ($1, 'whatsapp', $2, '\x00', true)`, tid, ext); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text) VALUES ($1, 'reply', '201011111111', 'شكرًا') RETURNING id::text`, tid).Scan(&ok); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text) VALUES ($1, 'reply', '201022222222', 'شكرًا') RETURNING id::text`, tid).Scan(&bad)
	})
	if err != nil {
		t.Fatal(err)
	}
	sender := &fakeSender{tenant: tid.String()}
	official := &fakeOfficial{tenant: tid}
	w := NewWorker(pool, nil, sender, orders.NewStore(pool), slog.Default()).WithOfficial(official)
	if err := w.deliverStore(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if len(sender.sent) != 0 || len(official.sent) != 2 {
		t.Fatalf("sender %v official %v", sender.sent, official.sent)
	}
	status := func(id string) (s string) {
		_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT status FROM whatsapp_outbox WHERE id = $1::uuid`, id).Scan(&s)
		})
		return s
	}
	if status(ok) != "sent" || status(bad) != "sent" {
		t.Fatalf("statuses %s %s", status(ok), status(bad))
	}
	// A refusal from Meta is final and kept on the row.
	official.fail = true
	var third string
	_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text) VALUES ($1, 'reply', '201033333333', 'x') RETURNING id::text`, tid).Scan(&third)
	})
	if err := w.deliverStore(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if status(third) != "failed" {
		t.Fatalf("refused send: %s", status(third))
	}

	// The store is on the due list while a message waits, and off it once all are answered.
	due := func() (d bool) {
		_ = pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM wa_outbox_due WHERE tenant_id = $1)`, tid).Scan(&d)
		return d
	}
	if err := w.due.Done(ctx, pool, tid, w.due.Has); err != nil || due() {
		t.Fatalf("due after all answered: %v %v", due(), err)
	}
	// A passing error (Meta busy, a restart before the answer) keeps the message handed; it is taken
	// again after its wait, and fails with a reason after officialTries.
	official.fail, official.busy = false, true
	var fourth string
	_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text) VALUES ($1, 'reply', '201044444444', 'x') RETURNING id::text`, tid).Scan(&fourth)
	})
	if !due() {
		t.Fatal("a new message puts the store on the due list")
	}
	age := func() {
		_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `UPDATE whatsapp_outbox SET handed_at = handed_at - INTERVAL '2 hours' WHERE id = $1::uuid`, fourth)
			return err
		})
	}
	if err := w.deliverStore(ctx, tid); err != nil || status(fourth) != "handed" {
		t.Fatalf("busy send: %s %v", status(fourth), err)
	}
	if err := w.due.Done(ctx, pool, tid, w.due.Has); err != nil || !due() {
		t.Fatal("a handed message keeps the store due")
	}
	sends := len(official.sent)
	if err := w.deliverStore(ctx, tid); err != nil || len(official.sent) != sends {
		t.Fatalf("taken again before its wait: %v", err)
	}
	official.busy = false
	age()
	if err := w.deliverStore(ctx, tid); err != nil || status(fourth) != "sent" {
		t.Fatalf("retry after the wait: %s %v", status(fourth), err)
	}
	official.busy = true
	var fifth string
	_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text, attempts, error) VALUES ($1, 'reply', '201055555555', 'x', $2, 'الرسالة x تنتظر موافقة Meta') RETURNING id::text`, tid, officialTries).Scan(&fifth)
	})
	if err := w.deliverStore(ctx, tid); err != nil || status(fifth) != "failed" {
		t.Fatalf("after the last try: %s %v", status(fifth), err)
	}
	// The failure keeps the last passing reason, not a guess that Meta is down.
	var reason string
	_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT error FROM whatsapp_outbox WHERE id = $1::uuid`, fifth).Scan(&reason)
	})
	if reason != "تعذّر الإرسال بعد عدة محاولات: الرسالة x تنتظر موافقة Meta" {
		t.Fatalf("give-up reason: %q", reason)
	}
	// A chosen number that disconnected waits: the message is not failed, it goes out on reconnect.
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE meta_channels SET status = 'needs_reconnect' WHERE tenant_id = $1`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	var waiting string
	_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text) VALUES ($1, 'reply', '201077777777', 'x') RETURNING id::text`, tid).Scan(&waiting)
	})
	w.Park()
	if err := w.deliverStore(ctx, tid); err != nil || status(waiting) != "queued" {
		t.Fatalf("disconnected number: %s %v, want queued", status(waiting), err)
	}
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE whatsapp_outbox SET status = 'failed' WHERE id = $1::uuid`, waiting)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	// Without an official number and with CoCo Done parked, a message fails with the reason.
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE meta_channels SET confirmations = false WHERE tenant_id = $1`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	var sixth string
	_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text) VALUES ($1, 'reply', '201066666666', 'x') RETURNING id::text`, tid).Scan(&sixth)
	})
	w.Park()
	if err := w.deliverStore(ctx, tid); err != nil || status(sixth) != "failed" {
		t.Fatalf("parked without a number: %s %v", status(sixth), err)
	}
}

// When Meta is slow the store gives its place to the others: what it did not reach waits in line
// with none of its tries used, and goes out in the next turn.
func TestSlowStoreGivesItsPlace(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "ws-"+suffix, "المالك", "", "ws-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	if _, err := pool.Exec(ctx, `INSERT INTO meta_channel_routes (external_id, tenant_id) VALUES ($1, $2)`, "ws-"+suffix, tid); err != nil {
		t.Fatal(err)
	}
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO meta_channels (tenant_id, kind, external_id, sealed_token, confirmations) VALUES ($1, 'whatsapp', $2, '\x00', true)`, tid, "ws-"+suffix); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text) SELECT $1, 'reply', '20101111111' || n, 'x' FROM generate_series(1, 3) n`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	official := &fakeOfficial{tenant: tid, slow: 20 * time.Millisecond}
	w := NewWorker(pool, nil, &fakeSender{tenant: tid.String()}, orders.NewStore(pool), slog.Default()).WithOfficial(official)
	w.turn = 10 * time.Millisecond
	left := func() (n, tried int) {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT count(*), COALESCE(sum(attempts), 0) FROM whatsapp_outbox WHERE tenant_id = $1 AND status = 'queued'`, tid).Scan(&n, &tried)
		}); err != nil {
			t.Fatal(err)
		}
		return n, tried
	}
	for want := 2; want >= 0; want-- {
		if err := w.deliverStore(ctx, tid); err != nil {
			t.Fatal(err)
		}
		if n, tried := left(); n != want || tried != 0 || len(official.sent) != 3-want {
			t.Fatalf("%d in line after %d tries, %d sent, want %d in line", n, tried, len(official.sent), want)
		}
	}
}
