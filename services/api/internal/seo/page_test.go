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

	"github.com/google/uuid"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/domains"
	"coco/services/api/internal/storefront"
)

type fakePages struct{}

func (fakePages) Config(context.Context, uuid.UUID) (storefront.Config, error) {
	return storefront.Config{Store: storefront.StoreInfo{Name: "هالة", Bio: "متجر هالة", Logo: "/img/logo.png"}}, nil
}

func (fakePages) Product(_ context.Context, _ uuid.UUID, ref string) (storefront.Product, error) {
	if ref != "p1" {
		return storefront.Product{}, errors.New("no")
	}
	return storefront.Product{ID: "p1", Number: "PR-1", Name: `فستان "أحمر" </script>`, Image: "https://img.test/a.jpg", Available: true,
		Variants:  []storefront.Variant{{Price: 25000, Availability: storefront.InStock}, {Price: 30000, Availability: storefront.SoldOut}},
		StorePage: &catalog.ProductStorePage{SeoDescription: "وصف الفستان"}}, nil
}

func (fakePages) Categories(context.Context, uuid.UUID) ([]storefront.Category, error) {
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
	if err != nil {
		t.Fatal(err)
	}
	return Inject(index, hd)
}

func TestPageHeads(t *testing.T) {
	cases := map[string][]string{
		"/":                 {"<title>هالة</title>", `content="متجر هالة"`, `href="https://hala.cocoorders.com/"`, `content="https://hala.cocoorders.com/img/logo.png"`, `"@type":"Store"`},
		"/product/p1":       {"وصف الفستان", `content="product"`, `"lowPrice":250`, `"highPrice":300`, `InStock`, `href="https://hala.cocoorders.com/product/p1"`},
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
