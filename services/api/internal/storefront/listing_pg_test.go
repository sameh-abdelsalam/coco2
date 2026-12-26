package storefront

import (
	"context"
	"fmt"
	"strings"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/catalog"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
	"coco/services/api/internal/settings"
	"coco/services/api/internal/themes"
)

// A theme reaches every product of a big store: an old category still shows its own products
// behind 60 newer ones, the lists are cut in pages with working order, and a page past the end
// opens the last one.
func TestThemeListsReachEveryProduct(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "li-"+suffix, "المالك", "", "li-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	cat := catalog.NewPGStore(pool)
	old, err := cat.CreateCategory(ctx, tid, catalog.Category{Name: "قديم & أصيل", Slug: "old", Status: "published"})
	if err != nil {
		t.Fatal(err)
	}
	// Another category named like the old one's address must not take its place.
	twin, err := cat.CreateCategory(ctx, tid, catalog.Category{Name: "old", Slug: "old-2", Status: "published"})
	if err != nil {
		t.Fatal(err)
	}
	add := func(name, category string) {
		code := uuid.NewString()
		if _, err := cat.CreateProduct(ctx, tid, catalog.Product{Name: name, Code: code, Category: category, Status: "published",
			Variants: []catalog.ProductVariant{{Name: "أساسي", SKU: code, Price: 100, Stock: 5}}}); err != nil {
			t.Fatal(err)
		}
	}
	add("OLD-1", old.Name)
	add("OLD-2", old.Name)
	add("TWIN", twin.Name)
	for i := range 60 {
		add(fmt.Sprintf("NEW-%02d", i), catalog.Uncategorized)
	}
	svc := NewService(pool, cat, settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool)).WithThemes(themes.NewDesigns(pool), "cocoorders.com")
	list := `{% for p in products %}[{{ p.name }}]{% endfor %}{{ pagination.page }}/{{ pagination.pages }}/{{ pagination.total }}`
	d := fullTheme("home")
	d.Sections["category"], d.Sections["products"] = list, list
	d.Sections["search"] = strings.Replace(list, "in products", "in results", 1)
	d.Sections["product"] = `{% for p in related %}[{{ p.name }}]{% endfor %}`
	render := func(a themes.Ask) string {
		t.Helper()
		out, err := svc.RenderDesign(ctx, tid, d, a)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	if out := render(themes.Ask{Page: "category", Ref: "old", Q: "NEW"}); !strings.Contains(out, "[OLD-1]") || !strings.Contains(out, "[OLD-2]") || strings.Contains(out, "NEW-") || strings.Contains(out, "TWIN") || !strings.Contains(out, "1/1/2") {
		t.Fatalf("category: %s", out)
	}
	if out := render(themes.Ask{Page: "products"}); strings.Count(out, "[") != 24 || !strings.Contains(out, "1/3/63") {
		t.Fatalf("first page: %s", out)
	}
	if out := render(themes.Ask{Page: "products", PageNo: 99}); strings.Count(out, "[") != 15 || !strings.Contains(out, "3/3/63") {
		t.Fatalf("past the end: %s", out)
	}
	if out := render(themes.Ask{Page: "search", Q: "NEW", PageNo: 2}); strings.Count(out, "[") != 24 || !strings.Contains(out, "2/3/60") {
		t.Fatalf("search: %s", out)
	}
	products, err := cat.ListProducts(ctx, tid)
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range products {
		if p.Name == "OLD-1" {
			if out := render(themes.Ask{Page: "product", Ref: p.ID}); !strings.Contains(out, "[OLD-2]") || strings.Contains(out, "OLD-1") || strings.Contains(out, "NEW-") {
				t.Fatalf("related: %s", out)
			}
		}
	}
}
