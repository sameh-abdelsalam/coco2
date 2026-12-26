package storekeys

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/ratelimit"
	"coco/services/api/internal/platform/ttlcache"
)

// Handler serves the owner's store connection routes and the storefront key test.
type Handler struct{ store *Store }

func NewHandler(store *Store) *Handler { return &Handler{store: store} }

// AdminRoutes go under /api/v1/admin in the owner-only group: the keys open the store's data.
func (h *Handler) AdminRoutes(r chi.Router) {
	r.Get("/store-connection", h.connection)
	r.Post("/store-connection/public-key/rotate", h.rotatePublic)
	r.Post("/store-connection/secret-keys", h.createSecret)
	r.Delete("/store-connection/secret-keys/{id}", h.revokeSecret)
	r.Put("/store-connection/origins", h.setOrigins)
}

// StorefrontRoutes go under /api/v1/storefront behind RequireStore.
func (h *Handler) StorefrontRoutes(r chi.Router) {
	r.Get("/ping", h.ping)
}

func (h *Handler) connection(w http.ResponseWriter, r *http.Request) {
	c, err := h.store.Connection(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, c)
}

func (h *Handler) rotatePublic(w http.ResponseWriter, r *http.Request) {
	k, err := h.store.RotatePublic(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"publicKey": k})
}

func (h *Handler) createSecret(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name string `json:"name"`
	}
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if len([]rune(req.Name)) > 60 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع البيانات.", map[string]string{"name": "اسم المفتاح 60 حرفًا على الأكثر."})
		return
	}
	k, full, err := h.store.CreateSecret(r.Context(), auth.TenantID(r), req.Name)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"key": k, "secret": full})
}

func (h *Handler) revokeSecret(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "المفتاح غير موجود.", nil)
		return
	}
	ok, err := h.store.RevokeSecret(r.Context(), auth.TenantID(r), id)
	if err != nil {
		httpx.Internal(w)
		return
	}
	if !ok {
		httpx.Error(w, http.StatusNotFound, "not_found", "المفتاح غير موجود.", nil)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) setOrigins(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Origins []string `json:"origins"`
	}
	if err := httpx.DecodeJSON(r, &req, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if len(req.Origins) > 20 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع البيانات.", map[string]string{"origins": "20 عنوانًا على الأكثر."})
		return
	}
	list, err := h.store.SetOrigins(r.Context(), auth.TenantID(r), req.Origins)
	if errors.Is(err, ErrBadHost) {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع البيانات.", map[string]string{"origins": "اكتب كل عنوان مثل mystore.com أو localhost:3000."})
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"origins": list})
}

// ping lets a store (or the dashboard's test button) check its key: it answers which store the
// key belongs to and which kind it is.
func (h *Handler) ping(w http.ResponseWriter, r *http.Request) {
	c, _ := FromContext(r.Context())
	info, err := h.store.Info(r.Context(), c.TenantID)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"store": info, "keyKind": c.Kind})
}

// LookupRoute serves GET /stores/{slug} (no key, no login): the platform store at
// cocoorders.com/store/<slug> reads the store's name and public key from its link name, then
// calls the storefront routes with that key. Limited per visitor address so names are not crawled.
func (h *Handler) LookupRoute(r chi.Router, limiter ratelimit.Limiter) {
	// Every visit starts here, so a store found is kept for a few seconds; one not found is not kept.
	found := ttlcache.New[PublicStore](10 * time.Second)
	lookup := func(find func(r *http.Request) (PublicStore, error)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			// Public data (a name and a public key), readable by any site.
			w.Header().Set("Access-Control-Allow-Origin", "*")
			if limiter != nil {
				if ok, _, retry, err := limiter.Allow(r.Context(), "store-lookup:"+r.RemoteAddr, 120, time.Minute); err == nil && !ok {
					w.Header().Set("Retry-After", retryAfter(retry))
					httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "طلبات كثيرة، حاول بعد قليل.", nil)
					return
				}
			}
			p, err := found.Get(strings.ToLower(r.URL.Path), func() (PublicStore, error) { return find(r.WithContext(context.WithoutCancel(r.Context()))) })
			if errors.Is(err, ErrStoreNotFound) {
				httpx.Error(w, http.StatusNotFound, "store_not_found", "هذا المتجر غير موجود.", nil)
				return
			}
			if errors.Is(err, ErrStorePaused) {
				httpx.Error(w, http.StatusForbidden, "store_paused", PausedMsg, nil)
				return
			}
			if err != nil {
				httpx.Internal(w)
				return
			}
			httpx.JSON(w, http.StatusOK, p)
		}
	}
	r.Get("/stores/{slug}", lookup(func(r *http.Request) (PublicStore, error) {
		return h.store.BySlug(r.Context(), chi.URLParam(r, "slug"))
	}))
	// A store opened on its own domain asks which store the domain is (custom domains, 0032).
	r.Get("/stores/by-host/{host}", lookup(func(r *http.Request) (PublicStore, error) {
		return h.store.ByHost(r.Context(), chi.URLParam(r, "host"))
	}))
}
