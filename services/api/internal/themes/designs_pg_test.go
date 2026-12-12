package themes

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
)

func newStore(t *testing.T, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	s := "th-" + uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(context.Background(), "متجر "+s, s, "المالك", "", s+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	return u.TenantID
}

func design(style string) Design {
	return Design{Sections: map[string]string{"home": "<h1>" + style + "</h1>"}, ThemeData: map[string]any{}, Style: style}
}

// A preview link opens only its own store's draft, only with the exact token and only before it
// expires; a renewed link kills the old one; a history link never opens in another store.
func TestPreviewTokensAreSecretPerStore(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	s := NewDesigns(pool)
	a, b := newStore(t, pool), newStore(t, pool)
	d, err := s.SaveDraft(ctx, a, design(".a{color:red}"))
	if err != nil {
		t.Fatal(err)
	}
	if got, err := s.DraftByToken(ctx, a, d.PreviewToken); err != nil || got.Style != ".a{color:red}" {
		t.Fatalf("own token: %v %v", got, err)
	}
	bad := []string{"", "x", d.PreviewToken + "x", d.PreviewToken[:len(d.PreviewToken)-1], strings.ToUpper(d.PreviewToken), " " + d.PreviewToken, "' OR 1=1 --"}
	for _, tok := range bad {
		if _, err := s.DraftByToken(ctx, a, tok); !errors.Is(err, ErrNoDraft) {
			t.Errorf("forged token %q: %v", tok, err)
		}
	}
	if _, err := s.DraftByToken(ctx, b, d.PreviewToken); !errors.Is(err, ErrNoDraft) {
		t.Fatalf("another store's token opened: %v", err)
	}
	renewed, err := s.RenewPreview(ctx, a)
	if err != nil || renewed.PreviewToken == d.PreviewToken {
		t.Fatalf("renew: %v", err)
	}
	if _, err := s.DraftByToken(ctx, a, d.PreviewToken); !errors.Is(err, ErrNoDraft) {
		t.Fatalf("old token still opens: %v", err)
	}
	if _, err := pool.Exec(ctx, `UPDATE store_theme_versions SET preview_until = NOW() - INTERVAL '1 second' WHERE tenant_id = $1`, a); err != nil {
		t.Fatal(err)
	}
	if _, err := s.DraftByToken(ctx, a, renewed.PreviewToken); !errors.Is(err, ErrNoDraft) {
		t.Fatalf("expired token opened: %v", err)
	}
	if _, err := s.RenewPreview(ctx, b); !errors.Is(err, ErrNoDraft) {
		t.Fatalf("renew without a draft: %v", err)
	}
	// History links.
	if _, err := s.RenewPreview(ctx, a); err != nil {
		t.Fatal(err)
	}
	if err := s.Publish(ctx, a); err != nil {
		t.Fatal(err)
	}
	h, err := s.History(ctx, a)
	if err != nil || len(h) < 2 || !h[0].Current {
		t.Fatalf("history: %+v %v", h, err)
	}
	for _, e := range h {
		if _, err := s.DraftByToken(ctx, a, e.token); err != nil {
			t.Errorf("history link %s: %v", e.Label, err)
		}
		if _, err := s.DraftByToken(ctx, b, e.token); !errors.Is(err, ErrNoDraft) {
			t.Errorf("history link opened in another store: %v", err)
		}
		if err := s.Restore(ctx, b, e.ID); !errors.Is(err, ErrNoDraft) {
			t.Errorf("restore of another store's entry: %v", err)
		}
	}
	if err := s.Restore(ctx, a, "not-a-uuid"); !errors.Is(err, ErrNoDraft) {
		t.Fatalf("bad id: %v", err)
	}
}

// Ten publishes of one draft at once: exactly one wins, the rest find no draft. Rollback then swaps
// back and forth.
func TestPublishRaceAndRollback(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	s := NewDesigns(pool)
	tid := newStore(t, pool)
	if err := s.Save(ctx, tid, design(".v0{}")); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SaveDraft(ctx, tid, design(".v1{}")); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	errs := make([]error, 10)
	for i := range errs {
		wg.Add(1)
		go func(i int) { defer wg.Done(); errs[i] = s.Publish(ctx, tid) }(i)
	}
	wg.Wait()
	won := 0
	for _, err := range errs {
		switch {
		case err == nil:
			won++
		case !errors.Is(err, ErrNoDraft):
			t.Fatalf("publish race: %v", err)
		}
	}
	if won != 1 {
		t.Fatalf("%d publishes won", won)
	}
	live := func() string {
		d, err := s.Get(ctx, tid)
		if err != nil {
			t.Fatal(err)
		}
		return d.Style
	}
	if live() != ".v1{}" {
		t.Fatalf("live after publish: %s", live())
	}
	for _, want := range []string{".v0{}", ".v1{}", ".v0{}"} {
		if err := s.Rollback(ctx, tid); err != nil || live() != want {
			t.Fatalf("rollback: %s %v, want %s", live(), err, want)
		}
	}
	if err := s.ResetToBuiltIn(ctx, tid); err != nil {
		t.Fatal(err)
	}
	if ok, _ := s.HasLive(ctx, tid); ok {
		t.Fatal("reset left a live design")
	}
	if err := s.Rollback(ctx, tid); err != nil || live() != ".v0{}" {
		t.Fatalf("rollback after reset: %s %v", live(), err)
	}
}

// Parallel saves, rollbacks and restores never deadlock, and 'previous' always stays a design that
// differs from the live one (each save keeps the one it replaced). History stays capped.
func TestParallelDesignChanges(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	s := NewDesigns(pool)
	tid := newStore(t, pool)
	var wg sync.WaitGroup
	errs := make(chan error, 60)
	for i := 0; i < 40; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			var err error
			switch i % 4 {
			case 3:
				err = s.Rollback(ctx, tid)
			case 2:
				err = s.ResetToBuiltIn(ctx, tid)
			default:
				err = s.Save(ctx, tid, design(fmt.Sprintf(".s%d{}", i)))
			}
			if err != nil && !errors.Is(err, ErrNoDraft) {
				errs <- err
			}
		}(i)
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Fatalf("parallel change: %v", err)
	}
	h, err := s.History(ctx, tid)
	if err != nil || len(h) == 0 || len(h) > HistoryKeep {
		t.Fatalf("history: %d %v", len(h), err)
	}
	// Two saves in a row: 'previous' is exactly the first.
	if err := s.Save(ctx, tid, design(".x{}")); err != nil {
		t.Fatal(err)
	}
	if err := s.Save(ctx, tid, design(".y{}")); err != nil {
		t.Fatal(err)
	}
	var prev string
	if err := pool.QueryRow(ctx, `SELECT style FROM store_theme_versions WHERE tenant_id = $1 AND kind = 'previous'`, tid).Scan(&prev); err != nil || prev != ".x{}" {
		t.Fatalf("previous: %q %v", prev, err)
	}
}

// Landing page slugs: only the safe form, never a store page name, one per store (another store may
// use it), and a page never shows in another store.
func TestLandingSlugs(t *testing.T) {
	in := func(slug string) LandingInput {
		return LandingInput{Slug: slug, Title: "عرض", Body: "<h1>{{ page.title }}</h1>", Style: "h1{color:#000}"}
	}
	for _, slug := range []string{"", "Sale", "عرض", "sale ", " sale", "-sale", "sale_1", "sa/le", "sale.html", "..", strings.Repeat("a", 64), "cart", "checkout", "search", "products", "product", "category", "track", "p", "api", "pay", "store"} {
		if f := in(slug).Validate(); f["slug"] == "" {
			t.Errorf("slug %q accepted", slug)
		}
	}
	for _, slug := range []string{"sale", "a", "eid-2026", strings.Repeat("a", 63), "products-sale"} {
		if f := in(slug).Validate(); len(f) != 0 {
			t.Errorf("slug %q refused: %v", slug, f)
		}
	}
	for _, css := range []string{"@import url(/a.css);", "h1{background:url(https://evil.example/x)}", `h1{background:image-set("https://evil.example/x" 1x)}`, `h1{background:\75 rl(https://evil.example/x)}`, strings.Repeat("a", MaxStyle+1)} {
		x := in("sale")
		x.Style = css
		if f := x.Validate(); f["style"] == "" {
			t.Errorf("style %.40q accepted", css)
		}
	}

	pool := testdb.Open(t)
	ctx := context.Background()
	s := NewDesigns(pool)
	a, b := newStore(t, pool), newStore(t, pool)
	p, err := s.SavePage(ctx, a, "", in("sale"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.SavePage(ctx, a, "", in("sale")); !errors.Is(err, ErrSlugTaken) {
		t.Fatalf("duplicate slug: %v", err)
	}
	if _, err := s.SavePage(ctx, b, "", in("sale")); err != nil {
		t.Fatalf("another store's same slug: %v", err)
	}
	if _, err := s.SavePage(ctx, b, p.ID, in("other")); !errors.Is(err, ErrPageNotFound) {
		t.Fatalf("edit of another store's page: %v", err)
	}
	if err := s.PublishPage(ctx, a, p.ID); err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.PageToShow(ctx, a, "sale", ""); err != nil {
		t.Fatalf("published page: %v", err)
	}
	if l, _, err := s.PageToShow(ctx, b, "sale", ""); err == nil && l.ID == p.ID {
		t.Fatal("a page showed in another store")
	}
	if err := s.DeletePage(ctx, b, p.ID); err != nil && !errors.Is(err, ErrPageNotFound) {
		t.Fatal(err)
	}
	if _, _, err := s.PageToShow(ctx, a, "sale", ""); err != nil {
		t.Fatalf("another store deleted the page: %v", err)
	}
}

// Parallel creates cannot pass MaxLandingPages.
func TestLandingPageCapUnderRace(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	s := NewDesigns(pool)
	tid := newStore(t, pool)
	if _, err := pool.Exec(ctx, `INSERT INTO store_pages (tenant_id, slug) SELECT $1, 'fill-' || g FROM generate_series(1, $2::int) g`, tid, MaxLandingPages-1); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_, _ = s.SavePage(ctx, tid, "", LandingInput{Slug: fmt.Sprintf("race-%d", i), Title: "x", Body: "<p>x</p>"})
		}(i)
	}
	wg.Wait()
	var n int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM store_pages WHERE tenant_id = $1`, tid).Scan(&n); err != nil || n != MaxLandingPages {
		t.Fatalf("pages: %d %v", n, err)
	}
}
