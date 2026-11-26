package storekeys

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/httpx"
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
