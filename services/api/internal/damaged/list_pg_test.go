package damaged

import (
	"context"
	"net/url"
	"testing"

	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/testdb"
)

// The damaged goods list is filtered, counted, summed and paged on the server; the tab counters
// cover every piece of the store.
func TestListPage(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "dm-"+suffix, "المالك", "", "dm-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	s := NewStore(pool)
	for _, d := range []Item{
		{ProductName: "قميص", Quantity: 2, UnitCost: 15000, Source: "shipping", OrderNumber: "OR-7", Status: "pending"},
		{ProductName: "بنطلون", Quantity: 1, UnitCost: 20000, Source: "return", OrderNumber: "OR-8", Status: "repaired"},
		{ProductName: "عباية", Quantity: 3, UnitCost: 10000, Source: "shipping", Status: "written_off"},
	} {
		if _, err := s.Create(ctx, tid, d); err != nil {
			t.Fatal(err)
		}
	}
	list := func(q string) Page {
		t.Helper()
		v, _ := url.ParseQuery(q)
		p, err := s.ListPage(ctx, tid, ParseListParams(v))
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	all := list("")
	// Loss: 2 x 150 pending + 3 x 100 written off; the repaired piece costs nothing.
	if all.Total != 3 || all.TabCounts[AttentionTab] != 1 || all.Summary != (Summary{Loss: 60000, Pieces: 6, Pending: 1, Recovered: 1}) {
		t.Fatalf("all: %d %v %+v", all.Total, all.TabCounts, all.Summary)
	}
	if all.Items[0].ProductName != "عباية" {
		t.Fatalf("newest first: %s", all.Items[0].ProductName)
	}
	p := list("tab=attention")
	if p.Total != 1 || p.Items[0].AttentionReason != "بانتظار قرارك في القطعة" || p.Summary.Loss != 30000 || p.TabCounts["all"] != 3 {
		t.Fatalf("attention: %d %+v %v", p.Total, p.Summary, p.TabCounts)
	}
	if p := list("source=shipping&search=" + url.QueryEscape("قميص")); p.Total != 1 || p.Items[0].OrderNumber != "OR-7" {
		t.Fatalf("source and search: %d", p.Total)
	}
	got, err := s.Get(ctx, tid, all.Items[1].ID)
	if err != nil || got.ProductName != "بنطلون" {
		t.Fatalf("get: %+v %v", got, err)
	}
}
