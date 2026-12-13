package oldlinks

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
)

func register(t *testing.T, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	s := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(context.Background(), "متجر "+s, "old-"+s, "المالك", "", "old-"+s+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	return u.TenantID
}

// A saved link is found however the visitor's address is written, moves when saved again, and is
// never seen by another store.
func TestOldLinks(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	tid, other := register(t, pool), register(t, pool)
	s := NewStore(pool)
	if err := s.save(ctx, tid, []pair{{"/products/watch", "/product/a"}, {"/products/watch", "/product/b"}, {"/?p=12", "/products"}, {"/index.php", "/"}}); err != nil {
		t.Fatal(err)
	}
	find := func(tenant uuid.UUID, uri, want string) {
		t.Helper()
		if got, _, err := s.Find(ctx, tenant, uri); err != nil || got != want {
			t.Fatalf("Find(%q) = %q %v, want %q", uri, got, err, want)
		}
	}
	find(tid, "/Products/Watch/?utm_source=fb", "/product/b")
	find(tid, "/?p=12", "/products")
	find(tid, "/index.php?id=9", "/") // no link for this query: the file's own link
	find(tid, "/?p=13", "")
	find(tid, "/", "")
	find(other, "/products/watch", "")

	// Ad tags stay; the part of the query that named the old page goes.
	if _, q, _ := s.Find(ctx, tid, "/products/watch?utm_source=fb&size=L"); q != "utm_source=fb&size=L" {
		t.Fatalf("query kept: %q", q)
	}
	if _, q, _ := s.Find(ctx, tid, "/?p=12&utm_source=fb"); q != "utm_source=fb" {
		t.Fatalf("query of a page named by it: %q", q)
	}

	if err := s.save(ctx, tid, []pair{{"/products/watch", "/product/c"}}); err != nil {
		t.Fatal(err)
	}
	find(tid, "/products/watch", "/product/c")
	links, total, err := s.list(ctx, tid, "watch", 1)
	if err != nil || total != 1 || len(links) != 1 || links[0].To != "/product/c" {
		t.Fatalf("list: %v %d %v", links, total, err)
	}
	if ok, err := s.remove(ctx, other, links[0].ID); err != nil || ok {
		t.Fatalf("another store removed the link: %v %v", ok, err)
	}
	if ok, err := s.remove(ctx, tid, links[0].ID); err != nil || !ok {
		t.Fatalf("remove: %v %v", ok, err)
	}
	find(tid, "/products/watch", "")
}
