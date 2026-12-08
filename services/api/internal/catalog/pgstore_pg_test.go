package catalog

import (
	"context"
	"strings"
	"testing"

	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/testdb"
)

// The record number the database assigns (migration 0021) comes back with the saved record, so
// the dashboard's copy of a created or renamed category shows it without a full reload.
func TestCategoryNumberComesBackWithTheSavedRecord(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "st-"+suffix, "المالك", "", "st-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	s := NewPGStore(pool)

	c, err := s.CreateCategory(ctx, tid, Category{Name: "أحذية " + suffix, Slug: "cat-" + suffix})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(c.Number, "CA-") {
		t.Fatalf("the created category carries its number, got %q", c.Number)
	}

	got, err := s.UpdateCategory(ctx, tid, c.ID, Category{Name: "أحذية رجالي " + suffix, Slug: "men-" + suffix})
	if err != nil {
		t.Fatal(err)
	}
	if got.Number != c.Number || got.Name != "أحذية رجالي "+suffix || got.Status != "published" {
		t.Fatalf("the updated category keeps its number: %+v", got)
	}
}
