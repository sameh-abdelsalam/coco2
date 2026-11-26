package damaged

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/httpx"
)

// Handler serves the damaged goods admin API.
type Handler struct{ store *Store }

// NewHandler returns the damaged goods handler.
func NewHandler(store *Store) *Handler { return &Handler{store: store} }

// Routes mounts the damaged goods endpoints under /api/v1/admin.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/damaged", h.List)
	r.Post("/damaged", h.Create)
	r.Put("/damaged/{id}", h.Update)
	r.Put("/damaged/{id}/status", h.SetStatus)
	r.Delete("/damaged/{id}", h.Delete)
}

func writeError(w http.ResponseWriter, err error) {
	var ve *ValidationError
	switch {
	case errors.As(err, &ve):
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "راجع الحقول المطلوبة.", ve.Fields)
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
	default:
		httpx.Internal(w)
	}
}

func decode(w http.ResponseWriter, r *http.Request) (Item, bool) {
	var d Item
	if err := httpx.DecodeJSON(r, &d, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات القطعة غير صالحة.", nil)
		return d, false
	}
	return d, true
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.List(r.Context(), auth.TenantID(r))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	d, ok := decode(w, r)
	if !ok {
		return
	}
	saved, err := h.store.Create(r.Context(), auth.TenantID(r), d)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": saved, "message": "تم تسجيل القطعة التالفة"})
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	d, ok := decode(w, r)
	if !ok {
		return
	}
	saved, err := h.store.Update(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), d)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": saved, "message": "تم حفظ التعديلات"})
}

func (h *Handler) SetStatus(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Status string `json:"status"`
	}
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات القطعة غير صالحة.", nil)
		return
	}
	saved, err := h.store.SetStatus(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), req.Status)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": saved, "message": "حالة التالف: " + StatusLabels[saved.Status]})
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	if err := h.store.Delete(r.Context(), auth.TenantID(r), chi.URLParam(r, "id")); err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم حذف القطعة"})
}
