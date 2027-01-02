package domains

import (
	"errors"
	"net"
	"net/http"
	"regexp"

	"github.com/go-chi/chi/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
)

// Handler serves the store's domain to the dashboard (owner only) and the HTTP check answers.
type Handler struct {
	store        *Store
	resolver     Resolver
	platformHost string
}

func NewHandler(store *Store, platformHost string) *Handler {
	return &Handler{store: store, resolver: net.DefaultResolver, platformHost: platformHost}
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
		out.DNS = append(out.DNS, Record{Type: "CNAME", Name: relativeName("www." + d.Domain), Value: h.platformHost})
	}
	if d.Order != nil && d.Status != StatusActive && d.Status != StatusReady {
		for _, t := range d.Order.TXT {
			out.Verify = append(out.Verify, Record{Type: "TXT", Name: relativeName(t.Host), Value: t.Value})
		}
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
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم فصل الدومين عن المتجر"})
}
