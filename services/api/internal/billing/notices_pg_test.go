package billing

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

type memNotifier struct{ sent []string }

func (m *memNotifier) Ending(_ context.Context, phone, _, _, _ string) error {
	m.sent = append(m.sent, "ending:"+phone)
	return nil
}
func (m *memNotifier) Ended(_ context.Context, phone, _, _, _ string) error {
	m.sent = append(m.sent, "ended:"+phone)
	return nil
}

func (m *memNotifier) Trial(_ context.Context, kind, phone, _, _, _ string) error {
	m.sent = append(m.sent, "trial-"+kind+":"+phone)
	return nil
}

func (m *memNotifier) to(phone string) []string {
	var out []string
	for _, x := range m.sent {
		if strings.HasSuffix(x, ":"+phone) {
			out = append(out, x)
		}
	}
	return out
}

// A store that paid before and ends in 3 days gets the 7-day message once; the next run sends nothing
// to it. The same store in its free week (never paid) gets the free-week messages instead.
func TestSendNoticesOnce(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	phone := fmt.Sprintf("010%08d", time.Now().UnixNano()%1e8)
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "nt-"+suffix, "المالك", phone, "nt-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	if err := db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE tenants SET paid_until = NOW() + INTERVAL '3 days' WHERE id = $1`, u.TenantID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, DefaultPrice)
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	trial := &memNotifier{}
	if err := s.SendNotices(ctx, Notices{WA: trial}, log); err != nil {
		t.Fatal(err)
	}
	// The free week, just signed up and ending in 3 days: the welcome and the free-week reminder.
	if got := strings.Join(trial.to(phone), ","); got != "trial-started:"+phone+",ending:"+phone && got != "ending:"+phone+",trial-started:"+phone {
		t.Fatalf("free week got: %v", got)
	}
	if err := db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO subscription_payments (tenant_id, amount_piasters, method, mobile, status, paid_at)
			VALUES ($1, 100, 'card', '01000000000', 'paid', NOW() - INTERVAL '90 days')`, u.TenantID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	first := &memNotifier{}
	if err := s.SendNotices(ctx, Notices{WA: first}, log); err != nil {
		t.Fatal(err)
	}
	if got := first.to(phone); len(got) != 1 || got[0] != "ending:"+phone {
		t.Fatalf("first run: %v", got)
	}
	again := &memNotifier{}
	if err := s.SendNotices(ctx, Notices{WA: again}, log); err != nil {
		t.Fatal(err)
	}
	if got := again.to(phone); len(got) != 0 {
		t.Fatalf("sent twice: %v", got)
	}
}

// A blocked store gets no subscription messages: its dates run from the block, not paid_until,
// and paying cannot open it.
func TestBlockedStoreGetsNoNotices(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	phone := fmt.Sprintf("011%08d", time.Now().UnixNano()%1e8)
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "blk-"+suffix, "المالك", phone, "blk-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, DefaultPrice)
	if err := s.Block(ctx, u.TenantID); err != nil {
		t.Fatal(err)
	}
	wa := &memNotifier{}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	if err := s.SendNotices(ctx, Notices{WA: wa}, log); err != nil {
		t.Fatal(err)
	}
	if got := wa.to(phone); len(got) != 0 {
		t.Fatalf("blocked store was messaged: %v", got)
	}
}
