package seo

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/domains"
	"coco/services/api/internal/storefront"
	"coco/services/api/internal/storekeys"
)

type fakePages struct{}

func (fakePages) Config(context.Context, uuid.UUID) (storefront.Config, error) {
	return storefront.Config{Store: storefront.StoreInfo{Name: "هالة", Bio: "متجر هالة", Logo: "/img/logo.png"}}, nil
}

func (fakePages) Product(_ context.Context, _ uuid.UUID, ref string) (storefront.Product, error) {
	if ref != "p1" {
		return storefront.Product{}, storefront.ErrNotFound
	}
	return storefront.Product{ID: "p1", Number: "PR-1", Name: `فستان "أحمر" </script>`, Image: "https://img.test/a.jpg", Available: true,
		Variants:  []storefront.Variant{{Price: 25000, Availability: storefront.InStock}, {Price: 30000, Availability: storefront.SoldOut}},
		StorePage: &catalog.ProductStorePage{SeoDescription: "وصف الفستان"}}, nil
}

func (fakePages) Categories(context.Context, uuid.UUID, int) ([]storefront.Category, error) {
	return []storefront.Category{{ID: "c1", Name: "فساتين", Slug: "dresses"}}, nil
}

func (fakePages) Landing(_ context.Context, _ uuid.UUID, slug, _ string) (storefront.LandingPage, error) {
	if slug != "offer" {
		return storefront.LandingPage{}, storefront.ErrNoPage
	}
	return storefront.LandingPage{Slug: "offer", Title: "عرض الصيف", Description: "خصم كبير", ProductID: "p1"}, nil
}

const index = "<html><head>\n<title>المتجر</title>\n<meta name=\"description\" content=\"x\" />\n<meta property=\"og:title\" content=\"x\" />\n</head><body></body></html>"

func head(t *testing.T, path string) string {
	t.Helper()
	hd, err := BuildHead(context.Background(), fakePages{}, uuid.New(), "https://hala.cocoorders.com", path)
	if err != nil && !errors.Is(err, errNoPage) {
		t.Fatal(err)
	}
	return Inject(index, hd)
}

func TestPageHeads(t *testing.T) {
	cases := map[string][]string{
		"/":                 {"<title>هالة</title>", `content="متجر هالة"`, `href="https://hala.cocoorders.com/"`, `content="https://hala.cocoorders.com/img/logo.png"`, `"@type":"Store"`},
		"/product/p1":       {"وصف الفستان", `content="product"`, `"@type":"Offer"`, `"price":250`, `InStock`, `href="https://hala.cocoorders.com/product/p1"`},
		"/category/dresses": {"<title>فساتين | هالة</title>", "فساتين من هالة."},
		"/offer":            {"<title>عرض الصيف | هالة</title>", `content="خصم كبير"`, `"@type":"Product"`},
		"/missing-page":     {"<title>هالة</title>"},
		"/product/nope":     {"<title>هالة</title>"},
	}
	for path, wants := range cases {
		got := head(t, path)
		for _, w := range wants {
			if !strings.Contains(got, w) {
				t.Errorf("%s: missing %s\n%s", path, w, got)
			}
		}
		if strings.Count(got, "<title>") != 1 || strings.Contains(got, `content="x"`) {
			t.Errorf("%s: default head lines kept:\n%s", path, got)
		}
	}
}

// A product name with quotes and </script> cannot break out of the tags or the JSON-LD.
func TestPageHeadEscapes(t *testing.T) {
	got := head(t, "/product/p1")
	if n := strings.Count(got, "</script>"); n != 1 {
		t.Errorf("want the one JSON-LD script, got %d closings:\n%s", n, got)
	}
	if !strings.Contains(got, "&#34;أحمر&#34;") {
		t.Errorf("quotes in the title not escaped:\n%s", got)
	}
}

func TestPageHandler(t *testing.T) {
	dir := t.TempDir()
	f := filepath.Join(dir, "index.html")
	if err := os.WriteFile(f, []byte(index), 0o600); err != nil {
		t.Fatal(err)
	}
	h := NewHandler(nil, fakeHosts{tid: uuid.New()}, "cocoorders.com").WithPages(fakePages{}, f)
	req := httptest.NewRequest(http.MethodGet, "/seo/page", nil)
	req.Host = "hala.cocoorders.com"
	req.Header.Set("X-Original-URI", "/product/p1?utm_source=x")
	rec := httptest.NewRecorder()
	h.page(rec, req)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "وصف الفستان") || strings.Contains(rec.Body.String(), "utm_source") {
		t.Fatalf("page: %d\n%s", rec.Code, rec.Body.String())
	}
	req.Host = "nobody.cocoorders.com"
	rec = httptest.NewRecorder()
	NewHandler(nil, fakeHosts{err: domains.ErrNotFound}, "cocoorders.com").WithPages(fakePages{}, f).page(rec, req)
	if rec.Code != 404 {
		t.Fatalf("unknown store: %d", rec.Code)
	}
}

type fakeOld map[string]string

func (f fakeOld) Find(_ context.Context, _ uuid.UUID, uri string) (string, string, error) {
	path, query, _ := strings.Cut(uri, "?")
	if path == "/db-down" {
		return "", "", errors.New("db down")
	}
	return f[path], query, nil
}

// An old address moves for good to its page, an unknown one is a real 404, and the platform address
// moves to the store's own domain.
func TestPageRedirects(t *testing.T) {
	f := filepath.Join(t.TempDir(), "index.html")
	if err := os.WriteFile(f, []byte(index), 0o600); err != nil {
		t.Fatal(err)
	}
	old := fakeOld{"/products/red-dress": "/product/p1", "/collections/all": "/category/c1", "/gone": "/product/deleted", "/product/p1": "/offer"}
	cases := []struct {
		domain, host, uri string
		code              int
		location          string
	}{
		{"", "hala.cocoorders.com", "/products/red-dress?utm_source=fb", 301, "https://hala.cocoorders.com/product/p1?utm_source=fb"},
		{"hala.com", "hala.com", "/collections/all", 301, "https://hala.com/category/dresses"}, // saved by id, opens by slug
		{"hala.com", "hala.com", "/gone", 404, ""},       // its new page was deleted
		{"hala.com", "hala.com", "/product/p1", 200, ""}, // the store's own page wins
		{"hala.com", "hala.com", "/product/nope", 404, ""},
		{"hala.com", "hala.com", "/a/b/c", 404, ""},
		{"hala.com", "hala.com", "/db-down", 500, ""}, // a failed lookup is never "no such page"
		{"hala.com", "hala.com", "/cart", 200, ""},
		{"hala.com", "hala.com", "/order-success/o1", 200, ""},
		{"hala.com", "hala.com", "/draft?page_preview=x", 200, ""},
		{"hala.com", "hala.cocoorders.com", "/product/p1?utm_source=fb", 301, "https://hala.com/product/p1?utm_source=fb"},
		{"hala.com", "www.hala.com", "/", 301, "https://hala.com/"},
		{"hala.com", "www.hala.com", "//evil.example/x", 301, "https://hala.com//evil.example/x"},
	}
	for _, c := range cases {
		h := NewHandler(nil, fakeHosts{tid: uuid.New(), domain: c.domain}, "cocoorders.com").WithPages(fakePages{}, f).WithOldLinks(old)
		router := chi.NewRouter()
		h.Routes(router)
		for _, method := range []string{http.MethodGet, http.MethodHead} { // link checkers ask with HEAD
			req := httptest.NewRequest(method, "/seo/page", nil)
			req.Host = c.host
			req.Header.Set("X-Original-URI", c.uri)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			if rec.Code != c.code || rec.Header().Get("Location") != c.location {
				t.Errorf("%s %s%s: %d %q, want %d %q", method, c.host, c.uri, rec.Code, rec.Header().Get("Location"), c.code, c.location)
			}
		}
	}
}

// The page carries the store's public key for the app; a store that cannot be opened carries none.
func TestStoreTag(t *testing.T) {
	h := &Handler{}
	if h.storeTag(context.Background(), "x") != "" {
		t.Fatal("no finder, no tag")
	}
	h.WithStore(func(_ context.Context, host string) (storekeys.PublicStore, error) {
		if host != "hala.cocoorders.com" {
			return storekeys.PublicStore{}, storekeys.ErrStorePaused
		}
		return storekeys.PublicStore{Name: "</script><b>", Slug: "hala", PublicKey: "pk_live_1"}, nil
	})
	got := h.storeTag(context.Background(), "hala.cocoorders.com")
	if !strings.Contains(got, `"publicKey":"pk_live_1"`) || strings.Count(got, "</script>") != 1 {
		t.Fatalf("tag = %s", got)
	}
	if h.storeTag(context.Background(), "paused.cocoorders.com") != "" {
		t.Fatal("a paused store must stay to the app's own message")
	}
}
