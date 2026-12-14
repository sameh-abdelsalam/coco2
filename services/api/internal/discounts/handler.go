package discounts

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
)

// Handler serves the discount codes admin API.
type Handler struct{ store Store }

// NewHandler returns the discounts handler.
func NewHandler(store Store) *Handler { return &Handler{store: store} }

// Routes mounts the discount endpoints under /api/v1/admin.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/discounts", h.List)
	r.Post("/discounts", h.Create)
	r.Put("/discounts/{id}", h.Update)
	r.Post("/discounts/{id}/toggle", h.Toggle)
	r.Delete("/discounts/{id}", h.Delete)
}

func writeStoreError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
	case errors.Is(err, ErrMaxUsesBelowUsed):
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "راجع الحقول المطلوبة.", map[string]string{"maxUses": err.Error()})
	case errors.Is(err, ErrCodeExists):
		httpx.Error(w, http.StatusConflict, "code_exists", err.Error(), map[string]string{"code": err.Error()})
	default:
		httpx.Internal(w)
	}
}

func decode(w http.ResponseWriter, r *http.Request) (Discount, bool) {
	var req Discount
	if err := httpx.DecodeJSON(r, &req, 32<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات كود الخصم غير صالحة.", nil)
		return req, false
	}
	return req, true
}

func invalid(w http.ResponseWriter, errs map[string]string) bool {
	if len(errs) == 0 {
		return false
	}
	httpx.Error(w, http.StatusUnprocessableEntity, "validation", "راجع الحقول المطلوبة.", errs)
	return true
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.List(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	req, ok := decode(w, r)
	if !ok || invalid(w, Validate(req, 0)) {
		return
	}
	d, err := h.store.Create(r.Context(), auth.TenantID(r), req)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": d})
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	req, ok := decode(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	// The saved usage count decides whether a smaller maximum is allowed; a failed read refuses the
	// change instead of validating against nothing.
	current, err := h.store.Get(r.Context(), auth.TenantID(r), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	if invalid(w, Validate(req, current.Used)) {
		return
	}
	d, err := h.store.Update(r.Context(), auth.TenantID(r), id, req)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": d})
}

func (h *Handler) Toggle(w http.ResponseWriter, r *http.Request) {
	d, err := h.store.Toggle(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"))
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": d})
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	if err := h.store.Delete(r.Context(), auth.TenantID(r), chi.URLParam(r, "id")); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
