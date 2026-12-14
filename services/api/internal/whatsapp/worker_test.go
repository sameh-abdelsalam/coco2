package whatsapp

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
)

func TestDailyLimitWarmsUpNewNumbers(t *testing.T) {
	now := time.Now()
	cases := []struct {
		age   string
		since time.Time
		want  int
	}{
		{"old", now, 200},
		{"new", now, 20},
		{"new", now.Add(-3 * 24 * time.Hour), 20 + 180*3/7},
		{"new", now.Add(-8 * 24 * time.Hour), 200},
		{"new", now.Add(48 * time.Hour), 20}, // connected_since ahead of now: first day, not less
		{"", now, 200},
	}
	for _, c := range cases {
		if got := DailyLimit(c.age, c.since, now); got != c.want {
			t.Errorf("%s since %v: got %d, want %d", c.age, now.Sub(c.since), got, c.want)
		}
	}
}

// fakeSender records what one store sends (the shared test database holds other stores too).
type fakeSender struct {
	tenant string
	sent   []string
}

func (f *fakeSender) SendMessage(_ context.Context, tenant, phone, _, ref string, _ json.RawMessage) error {
	if tenant == f.tenant {
		f.sent = append(f.sent, phone+"|"+ref)
	}
	return nil
}

// Queued messages go to CoCo Done only while the number is linked, then the result event marks them.
func TestDeliverAndResult(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "wa-"+suffix, "المالك", "", "wa-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	var msgID string
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text) VALUES ($1, 'confirmation', '201012345678', 'مرحبًا')
			RETURNING id::text`, tid).Scan(&msgID)
	})
	if err != nil {
		t.Fatal(err)
	}
	f := &fakeSender{tenant: tid.String()}
	w := NewWorker(pool, nil, f, orders.NewStore(pool), slog.Default())
	if err := w.Deliver(ctx); err != nil || len(f.sent) != 0 {
		t.Fatalf("not linked: nothing is sent (%v, %v)", f.sent, err)
	}
	if err := w.Apply(ctx, Event{Type: "connected", Tenant: tid.String()}); err != nil {
		t.Fatal(err)
	}
	if err := w.Deliver(ctx); err != nil || len(f.sent) != 1 || f.sent[0] != "201012345678|"+msgID {
		t.Fatalf("linked: %v %v", f.sent, err)
	}
	if err := w.Apply(ctx, Event{Type: "sent", Tenant: tid.String(), Ref: msgID}); err != nil {
		t.Fatal(err)
	}
	var status string
	_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT status FROM whatsapp_outbox WHERE id::text = $1`, msgID).Scan(&status)
	})
	if status != "sent" {
		t.Fatalf("status: %s", status)
	}
	// A late failed result for the same message does not flip it (or the order) back.
	if err := w.Apply(ctx, Event{Type: "failed", Tenant: tid.String(), Ref: msgID, Error: "late"}); err != nil {
		t.Fatal(err)
	}
	_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT status FROM whatsapp_outbox WHERE id::text = $1`, msgID).Scan(&status)
	})
	if status != "sent" {
		t.Fatalf("late failed flipped the message to %s", status)
	}

	// The message log shows it as sent with its time; the failed tab is empty.
	logOf := func(tab string) (items []LogMessage, counts map[string]int) {
		const secret = "0123456789abcdef0123456789abcdef"
		token, _ := auth.SignJWT(secret, auth.Claims{TenantID: tid.String(), UserID: u.ID.String(), Role: "owner"}, time.Hour, time.Now())
		req := httptest.NewRequest("GET", "/whatsapp/messages?status="+tab, nil)
		req.Header.Set("Authorization", "Bearer "+token)
		rec := httptest.NewRecorder()
		auth.RequireAuth(secret)(http.HandlerFunc(NewLogHandler(pool).List)).ServeHTTP(rec, req)
		var body struct {
			Data   []LogMessage   `json:"data"`
			Counts map[string]int `json:"counts"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || rec.Code != 200 {
			t.Fatalf("log %q: %d %s", tab, rec.Code, rec.Body.String())
		}
		return body.Data, body.Counts
	}
	items, counts := logOf("")
	if len(items) != 1 || items[0].Status != "sent" || items[0].DoneAt == nil || counts["sent"] != 1 {
		t.Fatalf("log: %+v %v", items, counts)
	}
	if failed, _ := logOf("failed"); len(failed) != 0 {
		t.Fatalf("failed tab: %+v", failed)
	}
}

// cancelSender simulates the shutdown landing inside the batch: the store's first send cancels
// the worker's context and fails, like an HTTP call does when the process is stopping.
type cancelSender struct {
	tenant string
	cancel context.CancelFunc
}

func (f *cancelSender) SendMessage(ctx context.Context, tenant, _, _, _ string, _ json.RawMessage) error {
	if tenant == f.tenant {
		f.cancel()
	}
	return ctx.Err()
}

// A send that fails on the canceled context must still put the claimed messages back in the
// queue: a requeue lost to the same cancellation would leave them handed for ever, and the
// handed timeout would later mark them failed with their orders.
func TestDeliverRequeuesWhenTheSendFails(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "wa-"+suffix, "المالك", "", "wa-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO whatsapp_links (tenant_id, state) VALUES ($1, 'connected')`, tid); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text) VALUES ($1, 'cart_recovery', '201012345678', 'مرحبًا')`, tid)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	runCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	w := NewWorker(pool, nil, &cancelSender{tenant: tid.String(), cancel: cancel}, orders.NewStore(pool), slog.Default())
	if err := w.Deliver(runCtx); err != nil {
		t.Fatalf("the batch returned to the queue, so delivery reports nothing: %v", err)
	}
	var status string
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT status FROM whatsapp_outbox WHERE tenant_id = $1`, tid).Scan(&status)
	}); err != nil {
		t.Fatal(err)
	}
	if status != "queued" {
		t.Fatalf("a canceled send left the message %q instead of queued", status)
	}
}

// A CoCo Done restart puts back what it was handed before it started, never what came after.
func TestRestartRequeuesOnlyOlderHanded(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "wa-"+suffix, "المالك", "", "wa-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	restart := time.Now().UTC()
	var lost, fresh string
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		ins := `INSERT INTO whatsapp_outbox (tenant_id, kind, phone, text, status, handed_at) VALUES ($1, 'cart_recovery', '201012345678', 'مرحبًا', 'handed', $2) RETURNING id::text`
		if err := tx.QueryRow(ctx, ins, tid, restart.Add(-time.Minute)).Scan(&lost); err != nil {
			return err
		}
		return tx.QueryRow(ctx, ins, tid, restart.Add(time.Second)).Scan(&fresh)
	})
	if err != nil {
		t.Fatal(err)
	}
	w := NewWorker(pool, nil, &fakeSender{tenant: tid.String()}, orders.NewStore(pool), slog.Default())
	if err := w.Apply(ctx, Event{Type: "restarted", Tenant: tid.String(), At: restart.Format(time.RFC3339Nano)}); err != nil {
		t.Fatal(err)
	}
	statusOf := func(id string) (s string) {
		_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT status FROM whatsapp_outbox WHERE id::text = $1`, id).Scan(&s)
		})
		return s
	}
	if s := statusOf(lost); s != "queued" {
		t.Fatalf("handed before the restart: %q, want queued", s)
	}
	if s := statusOf(fresh); s != "handed" {
		t.Fatalf("handed after the restart: %q, want handed", s)
	}
}
