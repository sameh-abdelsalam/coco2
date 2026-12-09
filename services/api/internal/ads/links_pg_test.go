package ads

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
)

// Click answers ErrNotFound only for a missing code or link; a database failure surfaces as itself,
// so a flaky read never tells a customer a working link does not exist.
func TestClickNotFoundVersusFailure(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ads-"+suffix, "المالك", "", "ads-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	s := NewStore(pool)
	target := "https://cocoorders.com/store/ads-" + suffix + "?utm_source=facebook"
	link, err := s.CreateLink(ctx, tid, "عيد", target, "meta")
	if err != nil {
		t.Fatal(err)
	}
	if got, err := s.Click(ctx, strings.ToLower(link.Code)); err != nil || got != target {
		t.Fatalf("click: %q %v", got, err)
	}
	if _, err := s.Click(ctx, "ZZZZZZZ"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown code: %v", err)
	}
	dead, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := s.Click(dead, strings.ToLower(link.Code)); err == nil || errors.Is(err, ErrNotFound) {
		t.Fatalf("a failed read answered as a missing link: %v", err)
	}
}
