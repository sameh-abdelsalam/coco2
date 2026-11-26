package whatsapp

import (
	"context"
	"encoding/json"
	"log/slog"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/testdb"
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

// Queued messages go to Koko Done only while the number is linked, then the result event marks them.
func TestDeliverAndResult(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "wa-"+suffix, "المالك", "wa-"+suffix+"@example.com", "hash")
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
}
