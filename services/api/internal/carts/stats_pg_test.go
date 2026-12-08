package carts

import (
	"context"
	"net/url"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/testdb"
)

// The report counts carts, recovered ones and their amounts, and breaks them down by step, product,
// source, campaign and governorate.
func TestStats(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "st-"+suffix, "المالك", "", "st-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO abandoned_carts (tenant_id, customer_name, phone, items, last_activity, status, value, step, attribution, governorate, recovered_total, messages_sent)
			VALUES ($1, 'أ', '01011111111', '[{"name":"قميص","quantity":2,"unitPrice":150}]', NOW(), 'abandoned', 30000, 'shipping', '{"campaign":"eid"}', 'الجيزة', 0, 1),
			       ($1, 'ب', '01022222222', '[{"name":"قميص","quantity":1,"unitPrice":150}]', NOW(), 'recovered_whatsapp', 15000, 'payment', '{}', 'القاهرة', 17000, 2)`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	day := time.Now().UTC().Truncate(24 * time.Hour)
	st, err := NewStore(pool).Stats(ctx, tid, day.AddDate(0, 0, -1), day)
	if err != nil {
		t.Fatal(err)
	}
	if st.Abandoned != 2 || st.RecoveredWA != 1 || st.RecoveryRate != 50 || st.AbandonedValue != 45000 || st.RecoveredByMsgs != 17000 || st.MessagesSent != 3 {
		t.Fatalf("totals: %+v", st)
	}
	if len(st.ByProducts) != 1 || st.ByProducts[0].Carts != 2 || st.ByProducts[0].Value != 45000 || len(st.BySteps) != 2 || len(st.ByGovernorates) != 2 {
		t.Fatalf("breakdowns: %+v", st)
	}

	// The paged list: tabs, counters and search.
	list := func(q url.Values) Page {
		t.Helper()
		p, err := NewStore(pool).List(ctx, tid, ParseListParams(q))
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	if p := list(url.Values{}); p.Total != 2 || p.TabCounts["attention"] != 1 || p.TabCounts["recovered_whatsapp"] != 1 {
		t.Errorf("all: %d, counters %v", p.Total, p.TabCounts)
	}
	if p := list(url.Values{"tab": {"attention"}}); p.Total != 1 || len(p.Carts) != 1 || p.Carts[0].Status != "abandoned" {
		t.Errorf("attention tab: %+v", p)
	}
	if p := list(url.Values{"search": {"0102222"}}); p.Total != 1 || len(p.Carts) != 1 || p.Carts[0].Phone != "01022222222" {
		t.Errorf("search by phone: total %d, rows %d", p.Total, len(p.Carts))
	}
	// A phone typed with Arabic-Indic digits finds the cart, like every phone path.
	if p := list(url.Values{"search": {"٠١٠٢٢٢٢"}}); p.Total != 1 || len(p.Carts) != 1 {
		t.Errorf("search by Arabic-digit phone: total %d, rows %d", p.Total, len(p.Carts))
	}
}
