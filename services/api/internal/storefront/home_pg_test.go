package storefront

import (
	"context"
	"strings"
	"testing"

	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/catalog"
	"koko/services/api/internal/discounts"
	"koko/services/api/internal/integrations"
	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/testdb"
	"koko/services/api/internal/settings"
	"koko/services/api/internal/themes"
)

// A store with a saved theme gets its home sections rendered on the server with its live products
// and slides; an unsafe template is refused; a store without a theme gets themed=false.
func TestThemedHome(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "th-"+suffix, "المالك", "th-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	cat := catalog.NewPGStore(pool)
	if _, err := cat.CreateProduct(ctx, tid, catalog.Product{Name: "حقيبة " + suffix, Code: "B-" + suffix, Category: catalog.Uncategorized,
		Status: "published", Variants: []catalog.ProductVariant{{Name: "أساسي", Price: 120000, Stock: 2}}}); err != nil {
		t.Fatal(err)
	}
	designs := themes.NewDesigns(pool)
	svc := NewService(pool, cat, settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool)).WithThemes(designs, "kokoorders.online")

	if h, err := svc.Home(ctx, tid); err != nil || h.Themed {
		t.Fatalf("no theme yet: %+v %v", h, err)
	}
	d := themes.Design{Slug: "test", Style: ".x{color:red}",
		Sections: map[string]string{
			"home_products_grid_template": `<h2>{{ section.title }}</h2>{% for product in products %}<a href="{{ product.url }}">{{ product.name }} {{ product.sale_price | money }} {{ product.availability }}</a>{% endfor %}`,
			"slider_template":             `{% for slide in slides %}<img src="{{ slide.image }}" alt="{{ slide.alt }}">{% endfor %}`,
		},
		ThemeData: map[string]any{"slides": []any{map[string]any{"image": "https://cdn/s.jpg", "alt": "عرض"}},
			"sections": map[string]any{"home_products_grid_template": map[string]any{"title": "جديدنا"}}},
	}
	if f := d.Validate(themes.Untrusted); len(f) != 0 {
		t.Fatalf("valid design refused: %v", f)
	}
	bad := themes.Design{Sections: map[string]string{"list_template": `<img src=x onerror="alert(1)">`}}
	if f := bad.Validate(themes.Untrusted); f["sections.list_template"] == "" {
		t.Fatal("unsafe template accepted")
	}
	if err := designs.Save(ctx, tid, d); err != nil {
		t.Fatal(err)
	}
	h, err := svc.Home(ctx, tid)
	if err != nil || !h.Themed || len(h.Sections) != 2 || h.Sections[0].ID != "slider_template" {
		t.Fatalf("home: %+v %v", h, err)
	}
	grid := h.Sections[1].HTML
	if !strings.Contains(grid, "<h2>جديدنا</h2>") || !strings.Contains(grid, "حقيبة "+suffix+" 1,200 ج.م low_stock") || !strings.Contains(grid, "https://kokoorders.online/store/th-"+suffix+"/product/") {
		t.Fatalf("grid: %s", grid)
	}
	if !strings.Contains(h.Sections[0].HTML, `alt="عرض"`) || h.Style != ".x{color:red}" {
		t.Fatalf("slider or style: %+v", h)
	}
}
