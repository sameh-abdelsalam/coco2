package customers

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/httpx"
)

// Handler serves the customers admin API.
type Handler struct{ store Store }

// NewHandler returns the customers handler.
func NewHandler(store Store) *Handler { return &Handler{store: store} }

// Routes mounts the customer endpoints under /api/v1/admin.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/customers", h.List)
	r.Post("/customers", h.Create)
	r.Get("/customers/{id}", h.Get)
	r.Put("/customers/{id}", h.Update)
	r.Delete("/customers/{id}", h.Delete)
}

func writeStoreError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
	case errors.Is(err, ErrPhoneExists):
		httpx.Error(w, http.StatusConflict, "phone_exists", err.Error(), map[string]string{"phone": err.Error()})
	default:
		httpx.Internal(w)
	}
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	page, err := h.store.List(r.Context(), auth.TenantID(r), ParseListParams(r.URL.Query()))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, page)
}

func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	c, err := h.store.Get(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"))
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": c})
}

func (h *Handler) decodeValid(w http.ResponseWriter, r *http.Request) (Customer, bool) {
	var req Customer
	if err := httpx.DecodeJSON(r, &req, 64<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات العميل غير صالحة.", nil)
		return req, false
	}
	if errs := Validate(req); len(errs) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "راجع الحقول المطلوبة.", errs)
		return req, false
	}
	return req, true
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	req, ok := h.decodeValid(w, r)
	if !ok {
		return
	}
	c, err := h.store.Create(r.Context(), auth.TenantID(r), req)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": c})
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	req, ok := h.decodeValid(w, r)
	if !ok {
		return
	}
	c, err := h.store.Update(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), req)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": c})
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	if err := h.store.Delete(r.Context(), auth.TenantID(r), chi.URLParam(r, "id")); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
