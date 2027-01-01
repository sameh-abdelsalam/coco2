// Package seo serves what search engines read about the stores (owner, 2026-11-29): robots.txt
// and sitemap.xml for every store, on its own domain or at <slug>.cocoorders.com, and a
// sitemap index of the platform's stores. The page titles, descriptions and structured data are
// written into each store page by the server (page.go) and set again by the store app (src/coco/seo.ts).
package seo

import (
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/domains"
	"coco/services/api/internal/storekeys"
)

// HostLookup finds the store that opens at a host, and its own domain when it has a working one
// ("" otherwise).
type HostLookup interface {
	Main(ctx context.Context, host string) (uuid.UUID, string, error)
}

// OldLinks finds the page an address of the store's previous website opens now ("" for none), and
// the part of its query the new page keeps.
type OldLinks interface {
	Find(ctx context.Context, tid uuid.UUID, uri string) (target, query string, err error)
}

// Handler answers nginx for /robots.txt and the sitemaps (the request's Host and X-Original-URI).
type Handler struct {
	pool         *pgxpool.Pool
	domains      HostLookup
	platformHost string
	pages        PageData // store pages with their head written (WithPages)
	index        *indexFile
	old          OldLinks
	store        func(ctx context.Context, host string) (storekeys.PublicStore, error)
}

func NewHandler(pool *pgxpool.Pool, domains HostLookup, platformHost string) *Handler {
	return &Handler{pool: pool, domains: domains, platformHost: platformHost}
}

// Routes: GET /seo/robots.txt, GET /seo/sitemap.xml and, with WithPages, GET /seo/page.
func (h *Handler) Routes(r chi.Router) {
	// HEAD too: link checkers, search tools and some link previews ask for the answer without its body.
	both := func(path string, fn http.HandlerFunc) {
		r.Get(path, fn)
		r.Head(path, fn)
	}
	both("/seo/robots.txt", h.robots)
	both("/seo/sitemap.xml", h.sitemap)
	if h.pages != nil {
		both("/seo/page", h.page) // a store page with its search and share data (page.go)
	}
}

// Pages a search engine never needs (the cart, checkout and order tracking).
var private = []string{"/cart", "/checkout", "/order"}

// Robots is a store's robots.txt on its own domain; base is the store's address ("https://hala.com").
func Robots(base string) string {
	var b strings.Builder
	b.WriteString("User-agent: *\nAllow: /\n")
	for _, p := range private {
		b.WriteString("Disallow: " + p + "\n")
	}
	b.WriteString("Sitemap: " + base + "/sitemap.xml\n")
	return b.String()
}

// PlatformRobots is the robots.txt of cocoorders.com: the intro site and the AI guide are open; the
// stores live on their own addresses (<slug>.cocoorders.com or their domain), so /store/ is closed.
func PlatformRobots(host string) string {
	// The intro site's own files (/store/_intro/) and the guide text the /ai page draws stay open.
	return "User-agent: *\nAllow: /\nAllow: /store/_intro/\nAllow: /api/v1/ai/llms.txt\nDisallow: /store/\nDisallow: /api/\nDisallow: /pay/\nSitemap: https://" + host + "/sitemap.xml\n"
}

func (h *Handler) host(r *http.Request) string {
	host := strings.ToLower(strings.TrimSpace(r.Host))
	if i := strings.IndexByte(host, ':'); i >= 0 {
		host = host[:i]
	}
	return strings.TrimSuffix(host, ".")
}

func (h *Handler) robots(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	host := h.host(r)
	if host == h.platformHost || host == "www."+h.platformHost {
		_, _ = w.Write([]byte(PlatformRobots(h.platformHost)))
		return
	}
	if _, _, err := h.domains.Main(r.Context(), host); err != nil {
		if errors.Is(err, domains.ErrNotFound) {
			http.NotFound(w, r)
			return
		}
		// A broken lookup is an error, not "no such store": crawlers retry a 500 but drop a 404.
		http.Error(w, "error", http.StatusInternalServerError)
		return
	}
	_, _ = w.Write([]byte(Robots("https://" + host)))
}

type urlEntry struct {
	Loc     string `xml:"loc"`
	LastMod string `xml:"lastmod,omitempty"`
}

type urlSet struct {
	XMLName xml.Name   `xml:"urlset"`
	NS      string     `xml:"xmlns,attr"`
	URLs    []urlEntry `xml:"url"`
}

type sitemapIndex struct {
	XMLName  xml.Name   `xml:"sitemapindex"`
	NS       string     `xml:"xmlns,attr"`
	Sitemaps []urlEntry `xml:"sitemap"`
}

const sitemapNS = "http://www.sitemaps.org/schemas/sitemap/0.9"

func writeXML(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	_, _ = w.Write([]byte(xml.Header))
	_ = xml.NewEncoder(w).Encode(v)
}

func (h *Handler) sitemap(w http.ResponseWriter, r *http.Request) {
	host := h.host(r)
	ctx := r.Context()
	if host == h.platformHost || host == "www."+h.platformHost {
		if r.URL.Query().Has("site") {
			h.platformSite(w)
			return
		}
		h.platformIndex(w, r)
		return
	}
	tid, domain, err := h.domains.Main(ctx, host)
	if err != nil {
		if errors.Is(err, domains.ErrNotFound) {
			http.NotFound(w, r)
			return
		}
		http.Error(w, "error", http.StatusInternalServerError)
		return
	}
	if domain != "" {
		host = domain // the pages are known by the store's own domain
	}
	h.storeSitemap(w, r, tid, "https://"+host)
}

// StorePages are a store's public pages: home, all products, each category, each published landing
// page and each product. A sitemap file holds at most 50,000 URLs (the protocol's limit): 2 fixed
// pages, 998 categories, 200 landing pages and 48,800 products.
func StorePages(ctx context.Context, tx pgx.Tx, tid uuid.UUID, base string) ([]urlEntry, error) {
	out := []urlEntry{{Loc: base + "/"}, {Loc: base + "/products"}}
	rows, err := tx.Query(ctx, `SELECT slug FROM categories WHERE tenant_id = $1 AND status = 'published' ORDER BY name LIMIT 998`, tid)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var slug string
		if err := rows.Scan(&slug); err != nil {
			rows.Close()
			return nil, err
		}
		if slug != "" {
			out = append(out, urlEntry{Loc: base + "/category/" + url.PathEscape(slug)})
		}
	}
	// A failed read must not pass as a short list (the products loop checks rows.Err too).
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	// Published landing pages (200 a store at most), so a page made for a campaign is found too.
	rows, err = tx.Query(ctx, `SELECT slug, updated_at FROM store_pages WHERE tenant_id = $1 AND published AND body <> '' ORDER BY updated_at DESC LIMIT 200`, tid)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var slug string
		var at time.Time
		if err := rows.Scan(&slug, &at); err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, urlEntry{Loc: base + "/" + url.PathEscape(slug), LastMod: at.UTC().Format("2006-01-02")})
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	// A published product in a hidden category is not shown in the store, so its address
	// stays out of the sitemap too (it would answer 404 and name a product kept private).
	rows, err = tx.Query(ctx, `SELECT p.id::text, p.updated_at FROM products p
		WHERE p.tenant_id = $1 AND p.status = 'published'
		  AND NOT EXISTS (SELECT 1 FROM categories c
			WHERE c.tenant_id = p.tenant_id AND c.name = p.category_name AND c.status <> 'published')
		ORDER BY p.updated_at DESC LIMIT 48800`, tid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var at time.Time
		if err := rows.Scan(&id, &at); err != nil {
			return nil, err
		}
		out = append(out, urlEntry{Loc: base + "/product/" + id, LastMod: at.UTC().Format("2006-01-02")})
	}
	return out, rows.Err()
}

func (h *Handler) storeSitemap(w http.ResponseWriter, r *http.Request, tid uuid.UUID, base string) {
	var urls []urlEntry
	err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		var err error
		urls, err = StorePages(r.Context(), tx, tid, base)
		return err
	})
	if err != nil {
		http.Error(w, "error", http.StatusInternalServerError)
		return
	}
	writeXML(w, urlSet{NS: sitemapNS, URLs: urls})
}

// platformIndex lists the sitemap of every active store on its subdomain (stores on their own domain list theirs there).
// IntroPages are the intro site's own pages (apps/landing-site App.tsx routes).
var IntroPages = []string{"/", "/privacy", "/coco-pay-privacy", "/terms", "/refund", "/data-deletion", "/ai"}

// platformSite is the intro site's sitemap, the first entry of the platform index (/sitemap.xml?site): an index may
// list only sitemaps, so its pages need a sitemap of their own. Same path, so nginx needs no new rule.
func (h *Handler) platformSite(w http.ResponseWriter) {
	set := urlSet{NS: sitemapNS}
	for _, p := range IntroPages {
		set.URLs = append(set.URLs, urlEntry{Loc: "https://" + h.platformHost + p})
	}
	writeXML(w, set)
}

func (h *Handler) platformIndex(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `SELECT t.slug FROM tenants t WHERE t.status = 'active' AND t.slug <> '' AND `+db.StoreState+` <> 'closed'
		AND NOT EXISTS (SELECT 1 FROM store_domains d WHERE d.tenant_id = t.id AND d.status = 'active' AND NOT d.away) ORDER BY t.slug LIMIT 49000`)
	if err != nil {
		http.Error(w, "error", http.StatusInternalServerError)
		return
	}
	defer rows.Close()
	idx := sitemapIndex{NS: sitemapNS, Sitemaps: []urlEntry{{Loc: "https://" + h.platformHost + "/sitemap.xml?site"}}}
	for rows.Next() {
		var slug string
		if err := rows.Scan(&slug); err != nil {
			http.Error(w, "error", http.StatusInternalServerError)
			return
		}
		idx.Sitemaps = append(idx.Sitemaps, urlEntry{Loc: fmt.Sprintf("https://%s.%s/sitemap.xml", slug, h.platformHost)})
	}
	if err := rows.Err(); err != nil {
		http.Error(w, "error", http.StatusInternalServerError)
		return
	}
	writeXML(w, idx)
}
