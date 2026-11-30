package domains

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

// Moving a store to its own domain keeps its Google ranking (owner, 2026-11-29): once the domain
// is active, every page of the old address kokoorders.online/store/<slug>/... answers a permanent
// 301 to the same page on the domain (path and query kept). nginx sends the page requests of
// /store/ here (deploy/server-setup.sh, @store_page); a store without an active domain gets the
// store page itself through X-Accel-Redirect, so nothing changes for it.

// StoreIndexPath is nginx's internal location that serves the store build's index.html.
const StoreIndexPath = "/_koko_store_index"

// ActiveDomainOfSlug is the active domain of the store with this link name ("" when none).
func (s *Store) ActiveDomainOfSlug(ctx context.Context, slug string) (string, error) {
	var domain string
	err := s.pool.QueryRow(ctx, `SELECT d.domain FROM store_domains d JOIN tenants t ON t.id = d.tenant_id
		WHERE t.slug = $1 AND t.status = 'active' AND d.status = 'active'`, strings.ToLower(slug)).Scan(&domain)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return domain, err
}

// RedirectTarget is where an old store address moves to, or "" to serve it as is. uri is the
// request path and query, for example /store/hala/products/12?ref=fb.
func RedirectTarget(uri, domain string) string {
	if domain == "" {
		return ""
	}
	u, err := url.ParseRequestURI(uri)
	if err != nil || !strings.HasPrefix(u.Path, "/store/") {
		return ""
	}
	rest := strings.TrimPrefix(u.Path, "/store/")
	if i := strings.IndexByte(rest, '/'); i >= 0 {
		rest = rest[i:]
	} else {
		rest = "/"
	}
	target := "https://" + domain + rest
	if u.RawQuery != "" {
		target += "?" + u.RawQuery
	}
	return target
}

// slugOf is the link name in /store/<slug>/...
func slugOf(uri string) string {
	p := strings.TrimPrefix(strings.SplitN(uri, "?", 2)[0], "/store/")
	if i := strings.IndexByte(p, '/'); i >= 0 {
		p = p[:i]
	}
	return p
}

// GateRoute answers nginx for a store page at /store/... (X-Original-URI): a 301 to the store's
// own domain, or the store page.
func (h *Handler) GateRoute(r chi.Router) {
	r.Get("/store-gate", func(w http.ResponseWriter, r *http.Request) {
		uri := r.Header.Get("X-Original-URI")
		if slug := slugOf(uri); slug != "" && slug != "assets" {
			domain, err := h.gate.Get(strings.ToLower(slug), func() (string, error) {
				return h.store.ActiveDomainOfSlug(context.WithoutCancel(r.Context()), slug)
			})
			if err == nil {
				if target := RedirectTarget(uri, domain); target != "" {
					w.Header().Set("Cache-Control", "public, max-age=3600")
					http.Redirect(w, r, target, http.StatusMovedPermanently)
					return
				}
			}
		}
		w.Header().Set("X-Accel-Redirect", StoreIndexPath)
		w.WriteHeader(http.StatusOK)
	})
}
