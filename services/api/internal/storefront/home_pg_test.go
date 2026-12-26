package storefront

import (
	"context"
	"errors"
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

// A store with a saved theme gets its home sections rendered on the server with its live products
// and slides; an unsafe template is refused; a store without a theme gets themed=false.
func TestThemedHome(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "th-"+suffix, "المالك", "", "th-"+suffix+"@example.com", "hash")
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
	svc := NewService(pool, cat, settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool)).WithThemes(designs, "cocoorders.com")

	if h := svc.homePage(ctx, tid, ""); h.Themed {
		t.Fatalf("no theme yet: %+v", h)
	}
	d := fullTheme(`{% for slide in slides %}<img src="{{ slide.image }}" alt="{{ slide.alt }}">{% endfor %}<h2>{{ section.title }}</h2>{% for product in products %}<a href="{{ product.url }}">{{ product.name }} {{ product.sale_price | money }} {{ product.availability }}</a>{% endfor %}`)
	d.Style = ".x{color:red}"
	d.ThemeData = map[string]any{"slides": []any{map[string]any{"image": "/s.jpg", "alt": "عرض"}},
		"sections": map[string]any{"home": map[string]any{"title": "جديدنا"}}}
	if f := d.Validate(themes.Untrusted); len(f) != 0 {
		t.Fatalf("valid design refused: %v", f)
	}
	bad := fullTheme(`<img src=x onerror="alert(1)">`)
	if f := bad.Validate(themes.Untrusted); f["sections.home"] == "" {
		t.Fatal("unsafe template accepted")
	}
	if f, err := svc.CheckDesign(ctx, tid, d); err != nil || len(f) != 0 {
		t.Fatalf("test render of a good theme: %v %v", f, err)
	}
	if err := designs.Save(ctx, tid, d); err != nil {
		t.Fatal(err)
	}
	h := svc.homePage(ctx, tid, "")
	if !h.Themed || !strings.Contains(h.HTML, "<h2>جديدنا</h2>") || !strings.Contains(h.HTML, "حقيبة "+suffix+" 1,200 ج.م low_stock") ||
		!strings.Contains(h.HTML, "https://th-"+suffix+".cocoorders.com/product/") || !strings.Contains(h.HTML, `alt="عرض"`) || h.Style != ".x{color:red}" {
		t.Fatalf("home: %+v", h)
	}
	// A product the store does not have shows the theme's not found page (here: empty body).
	if r, err := svc.Page(ctx, tid, themes.Ask{Page: "product", Ref: "missing"}, ""); err != nil || !r.Themed || strings.Contains(r.HTML, "<h1>") {
		t.Fatalf("missing product: %+v %v", r, err)
	}
	// All or nothing: a draft with a page that fails to render is never published.
	broken := fullTheme(`{{ 1 | nosuchfilter }}`)
	if _, err := designs.SaveDraft(ctx, tid, broken); err != nil {
		t.Fatal(err)
	}
	designs.SetChecker(svc.CheckDesign)
	var p *themes.Problems
	if err := designs.Publish(ctx, tid); !errors.As(err, &p) || p.Fields["sections.home"] == "" {
		t.Fatalf("broken theme published: %v", err)
	}
	// A live theme that fails at run time sends the whole store back to the built-in design.
	if err := designs.Save(ctx, tid, broken); err != nil {
		t.Fatal(err)
	}
	if h := svc.homePage(ctx, tid, ""); h.Themed {
		t.Fatal("a broken page was shown")
	}
	if r, _ := svc.Page(ctx, tid, themes.Ask{Page: "cart"}, ""); r.Themed {
		t.Fatal("the store is a mix after a page broke")
	}
	if err := designs.Save(ctx, tid, d); err != nil {
		t.Fatal(err)
	}
	if h := svc.homePage(ctx, tid, ""); !h.Themed {
		t.Fatal("a new design did not clear the broken mark")
	}
}
