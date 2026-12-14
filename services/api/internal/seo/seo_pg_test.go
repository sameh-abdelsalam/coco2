package seo

import (
	"context"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// A store's sitemap lists its home, products page, published categories and published products only.
func TestStorePages(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "seo-"+suffix, "المالك", "", "seo-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	var pages []urlEntry
	err = db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO categories (tenant_id, name, slug) VALUES ($1, 'ساعات', 'watches'), ($1, 'مخفي', 'hidden')`, u.TenantID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE categories SET status = 'hidden' WHERE tenant_id = $1 AND slug = 'hidden'`, u.TenantID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO products (tenant_id, name, code, status, category_name) VALUES
			($1, 'ساعة', 'W1', 'published', 'ساعات'), ($1, 'مسودة', 'W2', 'draft', 'ساعات'),
			($1, 'خاص', 'W3', 'published', 'مخفي')`, u.TenantID); err != nil {
			return err
		}
		pages, err = StorePages(ctx, tx, u.TenantID, "https://hala.com")
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	var locs []string
	for _, p := range pages {
		locs = append(locs, p.Loc)
	}
	all := strings.Join(locs, " ")
	if len(pages) != 4 || !strings.Contains(all, "https://hala.com/category/watches") || strings.Contains(all, "hidden") || !strings.Contains(all, "https://hala.com/product/") {
		t.Fatalf("pages: %v", locs)
	}
}

// A store with more categories than the file can hold lists at most 998 of them, so the sitemap
// stays within the protocol's 50,000 URLs (2 fixed pages + 998 categories + 49,000 products).
func TestStorePagesCapsCategories(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "seo-"+suffix, "المالك", "", "seo-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	var pages []urlEntry
	err = db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO categories (tenant_id, name, slug)
			SELECT $1, 'قسم ' || g, 'cat-' || g FROM generate_series(1, 999) g`, u.TenantID); err != nil {
			return err
		}
		pages, err = StorePages(ctx, tx, u.TenantID, "https://hala.com")
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(pages) != 1000 {
		t.Fatalf("pages: got %d, want 1000 (2 fixed + 998 of 999 categories)", len(pages))
	}
}
