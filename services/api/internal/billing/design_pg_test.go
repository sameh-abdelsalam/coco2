package billing

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
)

// A store has one open design request at a time; the panel sees it and its answer reaches the store.
func TestDesignRequests(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "design-"+suffix, "المالك", "", "d-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewStore(pool, 5)
	d, err := s.CreateDesignRequest(ctx, u.TenantID, "https://example.com", "", []string{"https://img/x.png"})
	if err != nil || d.StoreSlug != "design-"+suffix {
		t.Fatalf("create: %v %+v", err, d)
	}
	if _, err := s.CreateDesignRequest(ctx, u.TenantID, "https://example.com", "", []string{"https://img/y.png"}); err != errOpenRequest {
		t.Fatalf("second open request: %v", err)
	}
	all, _, err := s.AllDesignRequests(ctx, "new", suffix, 1)
	if err != nil || len(all) != 1 || all[0].ID != d.ID {
		t.Fatalf("panel list: %v %+v", err, all)
	}
	if err := s.AnswerDesignRequest(ctx, u.TenantID, d.ID, "done", "تم"); err != nil {
		t.Fatal(err)
	}
	mine, err := s.DesignRequests(ctx, u.TenantID)
	if err != nil || len(mine) != 1 || mine[0].Status != "done" || mine[0].Reply != "تم" {
		t.Fatalf("store list: %v %+v", err, mine)
	}
	if _, err := s.CreateDesignRequest(ctx, u.TenantID, "https://example.com", "", []string{"https://img/z.png"}); err != nil {
		t.Fatalf("new request after done: %v", err)
	}
}
