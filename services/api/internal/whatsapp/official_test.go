package whatsapp

import (
	"context"
	"errors"
	"log/slog"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/testdb"
)

type fakeOfficial struct {
	tenant uuid.UUID
	sent   []string
	fail   bool
}

func (f *fakeOfficial) SendOutbox(_ context.Context, tid uuid.UUID, kind, _, phone, _ string) error {
	if tid != f.tenant {
		return nil
	}
	f.sent = append(f.sent, kind+"|"+phone)
	if f.fail {
		return errors.New("refused")
	}
	return nil
}

// A store that confirms through the official connect sends there, never to Koko Done, and each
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
		if _, err := tx.Exec(ctx, `INSERT INTO meta_channels (tenant_id, kind, external_id, sealed_token, confirmations, template_status) VALUES ($1, 'whatsapp', $2, '\x00', true, 'APPROVED')`, tid, ext); err != nil {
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
	koko := &fakeSender{tenant: tid.String()}
	official := &fakeOfficial{tenant: tid}
	w := NewWorker(pool, nil, koko, orders.NewStore(pool), slog.Default()).WithOfficial(official)
	if err := w.deliverStore(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if len(koko.sent) != 0 || len(official.sent) != 2 {
		t.Fatalf("koko %v official %v", koko.sent, official.sent)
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
}
