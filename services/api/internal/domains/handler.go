package domains

import (
	"errors"
	"net"
	"net/http"
	"regexp"

	"github.com/go-chi/chi/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/httpx"
	"koko/services/api/internal/platform/ttlcache"
	"time"
)

// Handler serves the store's domain to the dashboard (owner only) and the HTTP check answers.
type Handler struct {
	store        *Store
	resolver     Resolver
	platformHost string
	// The active domain of each store link, kept a minute: the gate runs on every store page
	// opened on the platform address (audit A60).
	gate *ttlcache.Cache[string]
}

func NewHandler(store *Store, platformHost string) *Handler {
	return &Handler{store: store, resolver: net.DefaultResolver, platformHost: platformHost, gate: ttlcache.New[string](time.Minute)}
}

// Routes are the owner's: GET, PUT and DELETE /admin/domain.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/domain", h.get)
	r.Put("/domain", h.put)
	r.Delete("/domain", h.del)
}

// ChallengeRoute answers Let's Encrypt at /.well-known/acme-challenge/<token> on any host
// (nginx sends this path from every domain to the API).
func (h *Handler) ChallengeRoute(r chi.Router) {
	r.Get("/.well-known/acme-challenge/{token}", func(w http.ResponseWriter, r *http.Request) {
		v, err := h.store.Challenge(r.Context(), chi.URLParam(r, "token"))
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/plain")
		_, _ = w.Write([]byte(v))
	})
}

// view adds the DNS records to add to a stored domain.
func (h *Handler) view(r *http.Request, d row) Domain {
	out := d.public()
	ips := platformIPs(r.Context(), h.resolver, h.platformHost)
	out.DNS = Records(d.Domain, h.platformHost, ips)
	if d.WithWWW {
		out.DNS = append(out.DNS, Record{Type: "CNAME", Name: "www", Value: h.platformHost})
	}
	return out
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	d, err := h.store.get(r.Context(), auth.TenantID(r))
	if errors.Is(err, ErrNotFound) {
		httpx.JSON(w, http.StatusOK, map[string]any{"data": nil})
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": h.view(r, d)})
}

var wwwRe = regexp.MustCompile(`^www\.`)

func (h *Handler) put(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Domain  string `json:"domain"`
		WithWWW bool   `json:"withWww"`
	}
	if err := httpx.DecodeJSON(r, &in, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات غير صحيحة.", nil)
		return
	}
	domain, err := Normalize(in.Domain, h.platformHost)
	if err != nil {
		httpx.Error(w, http.StatusUnprocessableEntity, "invalid_domain", err.Error(), map[string]string{"domain": err.Error()})
		return
	}
	// "www.example.com" typed with the www option means the bare domain plus www.
	withWWW := in.WithWWW
	if wwwRe.MatchString(domain) && withWWW {
		domain = wwwRe.ReplaceAllString(domain, "")
	}
	if wwwRe.MatchString(domain) {
		withWWW = false
	}
	d, err := h.store.set(r.Context(), auth.TenantID(r), domain, withWWW)
	if errors.Is(err, ErrTaken) {
		httpx.Error(w, http.StatusConflict, "domain_taken", err.Error(), map[string]string{"domain": err.Error()})
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": h.view(r, d)})
}

func (h *Handler) del(w http.ResponseWriter, r *http.Request) {
	err := h.store.delete(r.Context(), auth.TenantID(r))
	if err != nil && !errors.Is(err, ErrNotFound) {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم فصل النطاق عن المتجر"})
}
