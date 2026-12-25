package collections

import (
	"context"
	"net/url"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// The collections list is filtered, counted, summed and paged on the server; the tiles cover all of
// the store's amounts whatever the filters.
func TestListPage(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "cl-"+suffix, "المالك", "", "cl-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	rows := []struct {
		number, customer, holder, kind, status, remitted string
		amount, fees, short                              int64
	}{
		{"OR-1", "سارة", "بوسطة", "company", "held", "", 50000, 3000, 0},
		{"OR-2", "محمد", "بوسطة", "company", "out_for_delivery", "", 40000, 0, 0},
		{"OR-3", "علي", "أحمد المندوب", "courier", "held", "", 20000, 0, 0},
		{"OR-4", "منى", "بوسطة", "company", "remitted", "2026-11-10", 30000, 2000, 0},
		{"OR-5", "هدى", "بوسطة", "company", "short", "2026-11-12", 10000, 0, 1500},
	}
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		for i, r := range rows {
			if _, err := tx.Exec(ctx, `INSERT INTO collections (tenant_id, order_number, customer_name, holder, holder_type, amount_piasters,
				fees_piasters, status, remitted_at, short_amount_piasters, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW() + $11 * interval '1 second')`,
				tid, r.number, r.customer, r.holder, r.kind, r.amount, r.fees, r.status, r.remitted, r.short, i); err != nil {
				return err
			}
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	s := NewPGStore(pool, nil)
	now := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	list := func(q string) Page {
		t.Helper()
		v, _ := url.ParseQuery(q)
		p, err := s.ListPage(ctx, tid, ParseListParams(v), now)
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	all := list("")
	if all.Total != 5 || all.TabCounts[AttentionTab] != 3 || all.TabCounts["held"] != 2 || all.Items[0].OrderNumber != "OR-5" {
		t.Fatalf("all: total %d counts %v first %s", all.Total, all.TabCounts, all.Items[0].OrderNumber)
	}
	if got := all.Items[0].AttentionReason; got != "وصل ناقصًا 15 ج.م، قيد المطالبة مع بوسطة" {
		t.Fatalf("short reason: %q", got)
	}
	sm := all.Summary
	// Remitted: OR-4's 28000 and the 8500 that did arrive of OR-5's short remittance.
	if sm.HeldCompanies != (Tile{47000, 1}) || sm.HeldCouriers != (Tile{20000, 1}) || sm.NotCollected != (Tile{40000, 1}) || sm.RemittedThisMonth != (Tile{36500, 2}) {
		t.Fatalf("tiles: %+v", sm)
	}
	if len(all.Holders) != 2 {
		t.Fatalf("holders: %v", all.Holders)
	}
	if p := list("type=courier"); p.Total != 1 || p.Items[0].Holder != "أحمد المندوب" || p.Summary.HeldCompanies.Count != 1 {
		t.Fatalf("type filter keeps the tiles: %d %+v", p.Total, p.Summary)
	}
	if p := list("tab=attention&holder=" + url.QueryEscape("بوسطة")); p.Total != 2 || p.TabCounts["all"] != 5 /* counters cover every amount */ {
		t.Fatalf("attention for one holder: %d %v", p.Total, p.TabCounts)
	}
	if p := list("search=or-3"); p.Total != 1 || p.Items[0].OrderNumber != "OR-3" {
		t.Fatalf("search: %d", p.Total)
	}
	if p := list("limit=2&page=3"); p.Total != 5 || len(p.Items) != 1 || p.Items[0].OrderNumber != "OR-1" {
		t.Fatalf("last page: %d %d", p.Total, len(p.Items))
	}
}
