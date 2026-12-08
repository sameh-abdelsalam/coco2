// Package seo serves what search engines read about the stores (owner, 2026-11-29): robots.txt
// and sitemap.xml for every store, on its own domain and at cocoorders.com/store/<slug>/, and a
// sitemap index of the platform's stores. The page titles, descriptions and structured data are
// set by the store itself (apps/storefront/src/koko/seo.ts).
package seo

import (
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/db"
	"koko/services/api/internal/domains"
)

// HostLookup finds the store whose active custom domain is a host.
type HostLookup interface {
	ByHost(ctx context.Context, host string) (uuid.UUID, error)
}

// Handler answers nginx for /robots.txt and the sitemaps (the request's Host and X-Original-URI).
type Handler struct {
	pool         *pgxpool.Pool
	domains      HostLookup
	platformHost string
}

func NewHandler(pool *pgxpool.Pool, domains HostLookup, platformHost string) *Handler {
	return &Handler{pool: pool, domains: domains, platformHost: platformHost}
}

// Routes: GET /seo/robots.txt and GET /seo/sitemap.xml.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/seo/robots.txt", h.robots)
	r.Get("/seo/sitemap.xml", h.sitemap)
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

// PlatformRobots is the robots.txt of cocoorders.com: the stores are open, the rest is not.
func PlatformRobots(host string) string {
	var b strings.Builder
	b.WriteString("User-agent: *\nAllow: /$\nAllow: /store/\n")
	for _, p := range private {
		b.WriteString("Disallow: /store/*" + p + "\n")
	}
	b.WriteString("Disallow: /api/\nDisallow: /pay/\n")
	b.WriteString("Sitemap: https://" + host + "/sitemap.xml\n")
	return b.String()
}

func (h *Handler) host(r *http.Request) string {
	host := strings.ToLower(strings.TrimSpace(r.Host))
	if i := strings.IndexByte(host, ':'); i >= 0 {
		host = host[:i]
	}
	return host
}

// slugOf reads /store/<slug>/... from the original request.
func slugOf(r *http.Request) string {
	p := strings.TrimPrefix(r.Header.Get("X-Original-URI"), "/store/")
	if i := strings.IndexByte(p, '/'); i > 0 {
		return strings.ToLower(p[:i])
	}
	return ""
}

func (h *Handler) robots(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	host := h.host(r)
	if host == h.platformHost || host == "www."+h.platformHost {
		_, _ = w.Write([]byte(PlatformRobots(h.platformHost)))
		return
	}
	if _, err := h.domains.ByHost(r.Context(), host); err != nil {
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
		slug := slugOf(r)
		if slug == "" {
			h.platformIndex(w, r)
			return
		}
		var tid uuid.UUID
		var hasDomain bool
		err := h.pool.QueryRow(ctx, `SELECT t.id, EXISTS(SELECT 1 FROM store_domains d WHERE d.tenant_id = t.id AND d.status = 'active')
			FROM tenants t WHERE t.slug = $1 AND t.status = 'active'`, slug).Scan(&tid, &hasDomain)
		if errors.Is(err, pgx.ErrNoRows) || hasDomain {
			// A store on its own domain lists its pages there; the old address moves with a 301.
			http.NotFound(w, r)
			return
		}
		if err != nil {
			http.Error(w, "error", http.StatusInternalServerError)
			return
		}
		h.storeSitemap(w, r, tid, "https://"+h.platformHost+"/store/"+slug)
		return
	}
	tid, err := h.domains.ByHost(ctx, host)
	if err != nil {
		if errors.Is(err, domains.ErrNotFound) {
			http.NotFound(w, r)
			return
		}
		http.Error(w, "error", http.StatusInternalServerError)
		return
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
		out = append(out, urlEntry{Loc: base + "/category/" + slug})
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
		out = append(out, urlEntry{Loc: base + "/p/" + slug, LastMod: at.UTC().Format("2006-01-02")})
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	rows, err = tx.Query(ctx, `SELECT id::text, updated_at FROM products WHERE tenant_id = $1 AND status = 'published'
		ORDER BY updated_at DESC LIMIT 48800`, tid)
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

// platformIndex lists the sitemap of every active store still at cocoorders.com/store/<slug>/.
func (h *Handler) platformIndex(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `SELECT t.slug FROM tenants t WHERE t.status = 'active' AND t.slug <> ''
		AND NOT EXISTS (SELECT 1 FROM store_domains d WHERE d.tenant_id = t.id AND d.status = 'active') ORDER BY t.slug LIMIT 49000`)
	if err != nil {
		http.Error(w, "error", http.StatusInternalServerError)
		return
	}
	defer rows.Close()
	idx := sitemapIndex{NS: sitemapNS}
	for rows.Next() {
		var slug string
		if err := rows.Scan(&slug); err != nil {
			http.Error(w, "error", http.StatusInternalServerError)
			return
		}
		idx.Sitemaps = append(idx.Sitemaps, urlEntry{Loc: fmt.Sprintf("https://%s/store/%s/sitemap.xml", h.platformHost, slug)})
	}
	if err := rows.Err(); err != nil {
		http.Error(w, "error", http.StatusInternalServerError)
		return
	}
	writeXML(w, idx)
}
