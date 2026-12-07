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

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

type memNotifier struct{ sent []string }

func (m *memNotifier) PayReminder(_ context.Context, phone, _, _ string) error {
	m.sent = append(m.sent, "pay:"+phone)
	return nil
}
func (m *memNotifier) Ending(_ context.Context, phone, _, _, _ string) error {
	m.sent = append(m.sent, "ending:"+phone)
	return nil
}
func (m *memNotifier) Ended(_ context.Context, phone, _, _, _ string) error {
	m.sent = append(m.sent, "ended:"+phone)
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

// A store ending in 3 days gets the 7-day message once; the next run sends nothing to it.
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
	first := &memNotifier{}
	if err := s.SendNotices(ctx, first, log); err != nil {
		t.Fatal(err)
	}
	if got := first.to(phone); len(got) != 1 || got[0] != "ending:"+phone {
		t.Fatalf("first run: %v", got)
	}
	again := &memNotifier{}
	if err := s.SendNotices(ctx, again, log); err != nil {
		t.Fatal(err)
	}
	if got := again.to(phone); len(got) != 0 {
		t.Fatalf("sent twice: %v", got)
	}
}
