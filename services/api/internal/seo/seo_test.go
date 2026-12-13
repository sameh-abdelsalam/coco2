package seo

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/domains"
)

func TestRobots(t *testing.T) {
	got := Robots("https://hala.com")
	for _, want := range []string{"Disallow: /cart", "Disallow: /checkout", "Sitemap: https://hala.com/sitemap.xml"} {
		if !strings.Contains(got, want) {
			t.Errorf("store robots missing %q:\n%s", want, got)
		}
	}
	got = PlatformRobots("cocoorders.com")
	for _, want := range []string{"Disallow: /store/\n", "Allow: /store/_intro/\n", "Allow: /api/v1/ai/llms.txt\n", "Disallow: /api/", "Sitemap: https://cocoorders.com/sitemap.xml"} {
		if !strings.Contains(got, want) {
			t.Errorf("platform robots missing %q:\n%s", want, got)
		}
	}
}

// fakeHosts answers Main without a database: a known store, no store, or a broken lookup.
type fakeHosts struct {
	domain string
	tid    uuid.UUID
	err    error
}

func (f fakeHosts) Main(context.Context, string) (uuid.UUID, string, error) {
	return f.tid, f.domain, f.err
}

func serve(h *Handler, target, host string) *httptest.ResponseRecorder {
	r := chi.NewRouter()
	h.Routes(r)
	req := httptest.NewRequest(http.MethodGet, target, nil)
	req.Host = host
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	return rec
}

// A store's robots.txt and sitemap are answered only for the platform host and the stores' own
// domains; a broken lookup is an error (500), not "no such store" (404, which crawlers drop).
func TestRobotsAndSitemapByHost(t *testing.T) {
	platform := "cocoorders.com"
	h := NewHandler(nil, fakeHosts{}, platform)

	rec := serve(h, "/seo/robots.txt", platform)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Disallow: /api/") {
		t.Fatalf("platform robots: %d %q", rec.Code, rec.Body.String())
	}

	h = NewHandler(nil, fakeHosts{err: domains.ErrNotFound}, platform)
	for _, target := range []string{"/seo/robots.txt", "/seo/sitemap.xml"} {
		if rec := serve(h, target, "hala.com"); rec.Code != http.StatusNotFound {
			t.Fatalf("unknown domain %s: %d", target, rec.Code)
		}
	}

	h = NewHandler(nil, fakeHosts{err: errors.New("db down")}, platform)
	for _, target := range []string{"/seo/robots.txt", "/seo/sitemap.xml"} {
		if rec := serve(h, target, "hala.com"); rec.Code != http.StatusInternalServerError {
			t.Fatalf("broken lookup %s: %d", target, rec.Code)
		}
	}
}

func TestHostTrimsTrailingDot(t *testing.T) {
	h := &Handler{}
	r := httptest.NewRequest("GET", "/robots.txt", nil)
	r.Host = "Hala.com.:443"
	if got := h.host(r); got != "hala.com" {
		t.Fatalf("host = %q, want hala.com", got)
	}
}

// The platform's own pages are in a sitemap of their own (an index lists only sitemaps).
func TestPlatformSiteSitemap(t *testing.T) {
	h := NewHandler(nil, fakeHosts{}, "cocoorders.com")
	rec := serve(h, "/seo/sitemap.xml?site", "cocoorders.com")
	body := rec.Body.String()
	if rec.Code != http.StatusOK || !strings.Contains(body, "<urlset") {
		t.Fatalf("site sitemap: %d %q", rec.Code, body)
	}
	for _, p := range IntroPages {
		if !strings.Contains(body, "<loc>https://cocoorders.com"+p+"</loc>") {
			t.Fatalf("missing %s in %q", p, body)
		}
	}
}
