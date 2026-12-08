package storefront

import (
	"context"
	"errors"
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

// A landing page: unsafe templates are refused; a new page is hidden until published; the draft shows
// only through its preview link; publish, rollback, hide and the slug rule; another store never sees it.
func TestLandingPages(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	reg := auth.NewPGStore(pool)
	u, err := reg.RegisterTenantAndOwner(ctx, "متجر "+suffix, "lp-"+suffix, "المالك", "", "lp-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	other, err := reg.RegisterTenantAndOwner(ctx, "متجر2 "+suffix, "lq-"+suffix, "المالك", "", "lq-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	designs := themes.NewDesigns(pool)
	svc := NewService(pool, catalog.NewPGStore(pool), settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool)).WithThemes(designs, "cocoorders.com")

	in := themes.LandingInput{Slug: "watch", Title: "ساعة", Body: `<h1>{{ page.title }} V1</h1><div data-koko-order-form="x"></div>`, Style: "h1{color:red}"}
	bad := in
	bad.Body = `<img src=x onerror="alert(1)"><script>alert(1)</script>`
	bad.Style = "body{background:url(https://evil.example/x.png)}"
	bad.Slug = "Bad Slug"
	if f := bad.Validate(); f["body"] == "" || f["style"] == "" || f["slug"] == "" {
		t.Fatalf("unsafe page accepted: %v", f)
	}
	if f := in.Validate(); len(f) > 0 {
		t.Fatalf("valid page refused: %v", f)
	}

	l, err := designs.SavePage(ctx, tid, "", in)
	if err != nil || !l.HasDraft || l.Published {
		t.Fatalf("save: %+v %v", l, err)
	}
	if _, err := svc.Landing(ctx, tid, "watch", ""); !errors.Is(err, ErrNoPage) {
		t.Fatalf("an unpublished page is visible: %v", err)
	}
	link := designs.PagePreviewLink(ctx, tid, "cocoorders.com", l)
	token := link[strings.Index(link, "page_preview=")+len("page_preview="):]
	if p, err := svc.Landing(ctx, tid, "watch", token); err != nil || p.Preview != "draft" || !strings.Contains(p.HTML, "ساعة V1") || !strings.Contains(p.HTML, "data-koko-order-form") {
		t.Fatalf("preview: %+v %v", p, err)
	}
	if _, err := svc.Landing(ctx, other.TenantID, "watch", token); !errors.Is(err, ErrNoPage) {
		t.Fatal("another store sees the page")
	}
	if _, err := designs.SavePage(ctx, tid, "", in); !errors.Is(err, themes.ErrSlugTaken) {
		t.Fatalf("slug taken: %v", err)
	}

	if err := designs.PublishPage(ctx, tid, l.ID); err != nil {
		t.Fatal(err)
	}
	if p, err := svc.Landing(ctx, tid, "watch", ""); err != nil || !strings.Contains(p.HTML, "V1") || p.Style != "h1{color:red}" {
		t.Fatalf("published: %+v %v", p, err)
	}
	in.Body = `<h1>V2</h1>`
	if _, err := designs.SavePage(ctx, tid, l.ID, in); err != nil {
		t.Fatal(err)
	}
	if p, _ := svc.Landing(ctx, tid, "watch", ""); !strings.Contains(p.HTML, "V1") {
		t.Fatal("customers see the new draft")
	}
	if err := designs.PublishPage(ctx, tid, l.ID); err != nil {
		t.Fatal(err)
	}
	if err := designs.RollbackPage(ctx, tid, l.ID); err != nil {
		t.Fatal(err)
	}
	if p, _ := svc.Landing(ctx, tid, "watch", ""); !strings.Contains(p.HTML, "V1") {
		t.Fatalf("rollback: %+v", p)
	}
	if err := designs.SetPagePublished(ctx, tid, l.ID, false); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Landing(ctx, tid, "watch", ""); !errors.Is(err, ErrNoPage) {
		t.Fatal("hidden page visible")
	}
	if err := designs.DeletePage(ctx, other.TenantID, l.ID); !errors.Is(err, themes.ErrPageNotFound) {
		t.Fatalf("another store deleted the page: %v", err)
	}
	if err := designs.DeletePage(ctx, tid, l.ID); err != nil {
		t.Fatal(err)
	}
}

// A store on its built-in home that publishes an AI design can go back to the built-in home with one
// click (rollback), and reset removes a design while keeping it for rollback.
func TestBuiltInHomeComesBack(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "bh-"+suffix, "المالك", "", "bh-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	designs := themes.NewDesigns(pool)
	svc := NewService(pool, catalog.NewPGStore(pool), settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool)).WithThemes(designs, "cocoorders.com")
	if _, err := designs.SaveDraft(ctx, tid, themes.Design{Slug: "ai", Sections: map[string]string{"list_template": "<h2>AI</h2>"}, ThemeData: map[string]any{}}); err != nil {
		t.Fatal(err)
	}
	if err := designs.Publish(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if h, _ := svc.Home(ctx, tid); !h.Themed {
		t.Fatal("published design not shown")
	}
	if err := designs.Rollback(ctx, tid); err != nil {
		t.Fatalf("no way back to the built-in home: %v", err)
	}
	if h, _ := svc.Home(ctx, tid); h.Themed {
		t.Fatalf("rollback kept the AI design: %+v", h)
	}
	if err := designs.Rollback(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if err := designs.ResetToBuiltIn(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if h, _ := svc.Home(ctx, tid); h.Themed {
		t.Fatal("reset kept the design")
	}
	if err := designs.Rollback(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if h, _ := svc.Home(ctx, tid); !h.Themed {
		t.Fatal("rollback after reset lost the design")
	}
}

// An addition (top_template / bottom_template only) keeps the built-in home; any other section replaces it.
func TestAddOnKeepsBuiltInHome(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ao-"+suffix, "المالك", "", "ao-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	designs := themes.NewDesigns(pool)
	svc := NewService(pool, catalog.NewPGStore(pool), settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool)).WithThemes(designs, "cocoorders.com")
	save := func(sections map[string]string) Home {
		if err := designs.Save(ctx, u.TenantID, themes.Design{Slug: "ai", Sections: sections, ThemeData: map[string]any{}}); err != nil {
			t.Fatal(err)
		}
		h, err := svc.Home(ctx, u.TenantID)
		if err != nil {
			t.Fatal(err)
		}
		return h
	}
	if h := save(map[string]string{"bottom_template": "<div>LOCATION</div>"}); !h.Themed || h.Replace || len(h.Sections) != 1 {
		t.Fatalf("an addition replaced the home: %+v", h)
	}
	if h := save(map[string]string{"bottom_template": "<div>L</div>", "list_template": "<h2>X</h2>"}); !h.Replace {
		t.Fatalf("a home section did not replace: %+v", h)
	}
}

// Every design the store showed is listed with its date, opens through its own preview link, and
// can be restored; the built-in home before the first change is the first entry.
func TestDesignHistory(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "hs-"+suffix, "المالك", "", "hs-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	designs := themes.NewDesigns(pool)
	svc := NewService(pool, catalog.NewPGStore(pool), settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool)).WithThemes(designs, "cocoorders.com")
	for _, w := range []string{"ONE", "TWO"} {
		if _, err := designs.SaveDraft(ctx, tid, themes.Design{Slug: "ai", Sections: map[string]string{"list_template": "<h2>" + w + "</h2>"}, ThemeData: map[string]any{}}); err != nil {
			t.Fatal(err)
		}
		if err := designs.Publish(ctx, tid); err != nil {
			t.Fatal(err)
		}
	}
	list, err := designs.History(ctx, tid)
	if err != nil || len(list) != 3 || !list[0].Current || !list[2].BuiltIn || list[2].Label != themes.LabelOriginal {
		t.Fatalf("history: %+v %v", list, err)
	}
	link := designs.HistoryPreviewLink(ctx, tid, "cocoorders.com", list[1])
	token := link[strings.Index(link, "preview=")+len("preview="):]
	h, _ := svc.HomePreview(ctx, tid, token)
	if h.Preview != "draft" || !strings.Contains(h.Sections[0].HTML, "ONE") {
		t.Fatalf("history preview: %+v", h)
	}
	if live, _ := svc.Home(ctx, tid); !strings.Contains(live.Sections[0].HTML, "TWO") {
		t.Fatal("a preview changed the live store")
	}
	if err := designs.Restore(ctx, tid, list[2].ID); err != nil {
		t.Fatal(err)
	}
	if live, _ := svc.Home(ctx, tid); live.Themed {
		t.Fatal("restoring the original did not bring the built-in home back")
	}
	if l2, _ := designs.History(ctx, tid); len(l2) != 4 || l2[0].Label != themes.LabelRestore {
		t.Fatalf("restore not recorded: %+v", l2)
	}
}

// The product page add-ons render with that product; other pages' sections never reach the home.
func TestProductPageSections(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ps-"+suffix, "المالك", "", "ps-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	designs := themes.NewDesigns(pool)
	svc := NewService(pool, catalog.NewPGStore(pool), settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool)).WithThemes(designs, "cocoorders.com")
	d := themes.Design{Slug: "ai", Sections: map[string]string{"product_bottom_template": "<p>PAGE {{ store.name }}</p>"}, ThemeData: map[string]any{}}
	if f := d.Validate(themes.Untrusted); len(f) > 0 {
		t.Fatalf("product section refused: %v", f)
	}
	if err := designs.Save(ctx, u.TenantID, d); err != nil {
		t.Fatal(err)
	}
	res, err := svc.PageSections(ctx, u.TenantID, "product", "missing", "")
	if err != nil || len(res.Sections) != 1 || !strings.Contains(res.Sections[0].HTML, "PAGE") {
		t.Fatalf("product sections: %+v %v", res, err)
	}
	if h, _ := svc.Home(ctx, u.TenantID); h.Replace || len(h.Sections) != 0 {
		t.Fatalf("a product section reached the home: %+v", h)
	}
	if res, _ := svc.PageSections(ctx, u.TenantID, "nope", "", ""); len(res.Sections) != 0 {
		t.Fatal("unknown page")
	}
}
