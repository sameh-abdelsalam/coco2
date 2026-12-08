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

// A draft never reaches customers: only its preview link shows it; publishing makes it live and
// keeps the replaced design; rollback swaps them back; a wrong or expired link shows the live design.
func TestDesignDraftPreviewPublishRollback(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "dr-"+suffix, "المالك", "", "dr-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	cat := catalog.NewPGStore(pool)
	designs := themes.NewDesigns(pool)
	svc := NewService(pool, cat, settings.NewStore(pool), integrations.NewPGStore(pool), discounts.NewPGStore(pool), orders.NewStore(pool)).WithThemes(designs, "cocoorders.com")
	design := func(word string) themes.Design {
		return themes.Design{Slug: "ai", Sections: map[string]string{"list_template": "<h2>" + word + "</h2>"}, ThemeData: map[string]any{}}
	}
	html := func(h Home) string {
		var b strings.Builder
		for _, s := range h.Sections {
			b.WriteString(s.HTML)
		}
		return b.String()
	}
	if err := designs.Save(ctx, tid, design("OLD")); err != nil {
		t.Fatal(err)
	}
	dr, err := designs.SaveDraft(ctx, tid, design("NEW"))
	if err != nil || len(dr.PreviewToken) < 20 {
		t.Fatalf("draft %+v %v", dr, err)
	}
	if h, _ := svc.Home(ctx, tid); !strings.Contains(html(h), "OLD") || h.Preview != "" {
		t.Fatalf("customers see the draft: %+v", h)
	}
	if h, _ := svc.HomePreview(ctx, tid, dr.PreviewToken); !strings.Contains(html(h), "NEW") || h.Preview != "draft" {
		t.Fatalf("preview: %+v", h)
	}
	if h, _ := svc.HomePreview(ctx, tid, "wrong"); !strings.Contains(html(h), "OLD") || h.Preview != "expired" {
		t.Fatalf("wrong link: %+v", h)
	}
	// An expired link shows the live design.
	if _, err := pool.Exec(ctx, `UPDATE store_theme_versions SET preview_until = NOW() - INTERVAL '1 minute' WHERE tenant_id = $1`, tid); err != nil {
		t.Fatal(err)
	}
	if h, _ := svc.HomePreview(ctx, tid, dr.PreviewToken); h.Preview != "expired" {
		t.Fatalf("expired link: %+v", h)
	}
	renewed, err := designs.RenewPreview(ctx, tid)
	if err != nil || renewed.PreviewToken == dr.PreviewToken {
		t.Fatalf("renew: %v", err)
	}
	if h, _ := svc.HomePreview(ctx, tid, renewed.PreviewToken); h.Preview != "draft" {
		t.Fatalf("renewed link: %+v", h)
	}
	if !strings.HasSuffix(designs.PreviewLink(ctx, tid, "cocoorders.com", renewed.PreviewToken), "https://dr-"+suffix+".cocoorders.com/?preview="+renewed.PreviewToken) {
		t.Fatal("preview link")
	}

	if err := designs.Publish(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if h, _ := svc.Home(ctx, tid); !strings.Contains(html(h), "NEW") {
		t.Fatalf("published: %+v", h)
	}
	if _, err := designs.GetDraft(ctx, tid); !errors.Is(err, themes.ErrNoDraft) {
		t.Fatal("draft left after publish")
	}
	if err := designs.Publish(ctx, tid); !errors.Is(err, themes.ErrNoDraft) {
		t.Fatalf("second publish: %v", err)
	}
	if ok, _ := designs.HasPrevious(ctx, tid); !ok {
		t.Fatal("no previous design kept")
	}
	if err := designs.Rollback(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if h, _ := svc.Home(ctx, tid); !strings.Contains(html(h), "OLD") {
		t.Fatalf("rollback: %+v", h)
	}
	if err := designs.Rollback(ctx, tid); err != nil { // a second rollback undoes the first
		t.Fatal(err)
	}
	if h, _ := svc.Home(ctx, tid); !strings.Contains(html(h), "NEW") {
		t.Fatalf("second rollback: %+v", h)
	}
	if _, err := designs.SaveDraft(ctx, tid, design("TMP")); err != nil {
		t.Fatal(err)
	}
	if err := designs.Discard(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if _, err := designs.GetDraft(ctx, tid); !errors.Is(err, themes.ErrNoDraft) {
		t.Fatal("draft left after discard")
	}
}
