package orders

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/httpx"
)

// PINChecker guards steps that need the owner's approval (auth.Handler.CheckOwnerPIN).
type PINChecker interface {
	CheckOwnerPIN(r *http.Request, pin string) error
}

// Handler serves the orders admin API (docs/04_API_CONTRACTS.md, section 3.1).
type Handler struct {
	store *Store
	pins  PINChecker
}

// NewHandler returns the orders handler.
func NewHandler(store *Store, pins PINChecker) *Handler { return &Handler{store: store, pins: pins} }

// PINHeader carries the owner's PIN when an employee does a step that needs it.
const PINHeader = "X-Owner-Pin"

// Routes mounts the order endpoints under /api/v1/admin.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/orders", h.List)
	r.Post("/orders", h.Create)
	r.Get("/orders/{id}", h.Get)
	r.Put("/orders/{id}", h.Update)
	r.Delete("/orders/{id}", h.Delete)
}

func actorName(r *http.Request) string {
	c, _ := auth.ClaimsFromContext(r.Context())
	return c.Name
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

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	p := ParseListParams(r.URL.Query(), h.store.now(), h.store.loc)
	page, err := h.store.List(r.Context(), auth.TenantID(r), p)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, page)
}

func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	v, err := h.store.Get(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": v})
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var req CreateRequest
	if err := httpx.DecodeJSON(r, &req, 256<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	v, err := h.store.Create(r.Context(), auth.TenantID(r), req, actorName(r))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": v, "message": "تم إنشاء الطلب"})
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	var req UpdateRequest
	if err := httpx.DecodeJSON(r, &req, 256<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	v, err := h.store.Update(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), req, actorName(r))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": v, "message": "تم حفظ تعديلات الطلب"})
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	if err := h.pins.CheckOwnerPIN(r, r.Header.Get(PINHeader)); err != nil {
		auth.WritePINError(w, err)
		return
	}
	if err := h.store.Delete(r.Context(), auth.TenantID(r), chi.URLParam(r, "id")); err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم حذف الطلب"})
}
