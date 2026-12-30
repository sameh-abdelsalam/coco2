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

	in := themes.LandingInput{Slug: "watch", Title: "ساعة", Body: `<h1>{{ page.title }} V1</h1><div data-coco-order-form="x"></div>`, Style: "h1{color:red}"}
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
	if p, err := svc.Landing(ctx, tid, "watch", token); err != nil || p.Preview != "draft" || !strings.Contains(p.HTML, "ساعة V1") || !strings.Contains(p.HTML, "data-coco-order-form") {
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
	in.Body, in.Slug, in.Title = `<h1>{{ page.title }} V2</h1>`, "watch-2", "ساعة جديدة"
	if l, err = designs.SavePage(ctx, tid, l.ID, in); err != nil {
		t.Fatal(err)
	}
	// Nothing of the draft reaches customers, its address and title included.
	if p, _ := svc.Landing(ctx, tid, "watch", ""); !strings.Contains(p.HTML, "V1") || p.Title != "ساعة" {
		t.Fatalf("customers see the new draft: %+v", p)
	}
	if _, err := svc.Landing(ctx, tid, "watch-2", ""); !errors.Is(err, ErrNoPage) {
		t.Fatalf("the draft's address is live before publishing: %v", err)
	}
	link = designs.PagePreviewLink(ctx, tid, "cocoorders.com", l)
	token = link[strings.Index(link, "page_preview=")+len("page_preview="):]
	if p, err := svc.Landing(ctx, tid, "watch", token); err != nil || p.Slug != "watch-2" || !strings.Contains(p.HTML, "ساعة جديدة V2") {
		t.Fatalf("preview of the new details: %+v %v", p, err)
	}
	if err := designs.PublishPage(ctx, tid, l.ID); err != nil {
		t.Fatal(err)
	}
	if p, err := svc.Landing(ctx, tid, "watch-2", ""); err != nil || p.Title != "ساعة جديدة" {
		t.Fatalf("published details: %+v %v", p, err)
	}
	if _, err := svc.Landing(ctx, tid, "watch", ""); !errors.Is(err, ErrNoPage) {
		t.Fatalf("the old address still opens: %v", err)
	}
	if err := designs.RollbackPage(ctx, tid, l.ID); err != nil {
		t.Fatal(err)
	}
	if p, _ := svc.Landing(ctx, tid, "watch", ""); !strings.Contains(p.HTML, "V1") || p.Title != "ساعة" {
		t.Fatalf("rollback: %+v", p)
	}
	// An address another page took stays refused, at the save and at the publish.
	in.Slug = "bag"
	bag, err := designs.SavePage(ctx, tid, "", in)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := designs.SavePage(ctx, tid, l.ID, in); !errors.Is(err, themes.ErrSlugTaken) {
		t.Fatalf("a live page took another page's address: %v", err)
	}
	in.Slug = "shoe"
	if _, err := designs.SavePage(ctx, tid, l.ID, in); err != nil {
		t.Fatal(err)
	}
	if _, err := designs.SavePage(ctx, tid, bag.ID, in); err != nil {
		t.Fatal(err)
	}
	if err := designs.PublishPage(ctx, tid, l.ID); !errors.Is(err, themes.ErrSlugTaken) {
		t.Fatalf("published on a taken address: %v", err)
	}
	if err := designs.DiscardPageDraft(ctx, tid, l.ID); err != nil {
		t.Fatal(err)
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
	if _, err := designs.SaveDraft(ctx, tid, fullTheme("<h2>AI</h2>")); err != nil {
		t.Fatal(err)
	}
	if err := designs.Publish(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if h := svc.homePage(ctx, tid, ""); !h.Themed {
		t.Fatal("published design not shown")
	}
	if err := designs.Rollback(ctx, tid); err != nil {
		t.Fatalf("no way back to the built-in home: %v", err)
	}
	if h := svc.homePage(ctx, tid, ""); h.Themed {
		t.Fatalf("rollback kept the AI design: %+v", h)
	}
	if err := designs.Rollback(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if err := designs.ResetToBuiltIn(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if h := svc.homePage(ctx, tid, ""); h.Themed {
		t.Fatal("reset kept the design")
	}
	if err := designs.Rollback(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if h := svc.homePage(ctx, tid, ""); !h.Themed {
		t.Fatal("rollback after reset lost the design")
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
		if _, err := designs.SaveDraft(ctx, tid, fullTheme("<h2>"+w+"</h2>")); err != nil {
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
	h := svc.homePage(ctx, tid, token)
	if h.Preview != "draft" || !strings.Contains(h.HTML, "ONE") {
		t.Fatalf("history preview: %+v", h)
	}
	if live := svc.homePage(ctx, tid, ""); !strings.Contains(live.HTML, "TWO") {
		t.Fatal("a preview changed the live store")
	}
	if err := designs.Restore(ctx, tid, list[2].ID); err != nil {
		t.Fatal(err)
	}
	if live := svc.homePage(ctx, tid, ""); live.Themed {
		t.Fatal("restoring the original did not bring the built-in home back")
	}
	if l2, _ := designs.History(ctx, tid); len(l2) != 4 || l2[0].Label != themes.LabelRestore {
		t.Fatalf("restore not recorded: %+v", l2)
	}
}
