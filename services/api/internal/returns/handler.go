package returns

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/httpx"
)

// Handler serves the return cases admin API.
type Handler struct{ store *Store }

// NewHandler returns the return cases handler.
func NewHandler(store *Store) *Handler { return &Handler{store: store} }

// Routes mounts the return case endpoints under /api/v1/admin.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/returns", h.List)
	r.Post("/returns", h.Register)
	r.Post("/returns/quote", h.Quote)
	r.Get("/returns/carried", h.Carried)
	r.Get("/returns/{id}", h.Get)
	r.Put("/returns/{id}", h.Update)
	r.Delete("/returns/{id}", h.Delete)
	r.Post("/returns/{id}/receive", h.Receive)
	r.Post("/returns/{id}/settle", h.Settle)
}

func actor(r *http.Request) orders.Actor {
	c, _ := auth.ClaimsFromContext(r.Context())
	return orders.Actor{Name: c.Name, Member: true}
}

func writeError(w http.ResponseWriter, err error) {
	var ve *ValidationError
	var se *orders.StepError
	switch {
	case errors.As(err, &ve):
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "راجع الحقول المطلوبة.", ve.Fields)
	case errors.As(err, &se):
		httpx.Error(w, http.StatusUnprocessableEntity, "step_refused", se.Message, nil)
	case errors.Is(err, ErrNotFound), errors.Is(err, orders.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
	default:
		httpx.Internal(w)
	}
}

// List answers one page of the returns list (tab, filters, search, page; counters and sums), or,
// with ?orderId=, every case of one order (the return window counts the pieces already returned).
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	if id := r.URL.Query().Get("orderId"); id != "" {
		list, err := h.store.ForOrder(r.Context(), auth.TenantID(r), id)
		if err != nil {
			writeError(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
		return
	}
	page, err := h.store.ListPage(r.Context(), auth.TenantID(r), ParseListParams(r.URL.Query()))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, page)
}

func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	c, err := h.store.Get(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": c})
}

// Carried lists what a customer owes from earlier cases (?phone=), for the create-order page.
func (h *Handler) Carried(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.Carried(r.Context(), auth.TenantID(r), r.URL.Query().Get("phone"))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

func (h *Handler) Register(w http.ResponseWriter, r *http.Request) {
	var req RegisterRequest
	if err := httpx.DecodeJSON(r, &req, 128<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الحالة غير صالحة.", nil)
		return
	}
	c, err := h.store.Register(r.Context(), auth.TenantID(r), req, actor(r))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": c, "message": "تم تسجيل الحالة"})
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	var c ReturnCase
	if err := httpx.DecodeJSON(r, &c, 128<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الحالة غير صالحة.", nil)
		return
	}
	saved, err := h.store.Update(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), c, actor(r))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": saved, "message": "تم حفظ التعديلات"})
}

func (h *Handler) Receive(w http.ResponseWriter, r *http.Request) {
	var req ReceiveRequest
	if err := httpx.DecodeJSON(r, &req, 64<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الفحص غير صالحة.", nil)
		return
	}
	c, err := h.store.Receive(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), req, actor(r))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": c, "message": "تم تسجيل وصول القطع وفحصها"})
}

func (h *Handler) Settle(w http.ResponseWriter, r *http.Request) {
	var req SettleRequest
	if err := httpx.DecodeJSON(r, &req, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات التسوية غير صالحة.", nil)
		return
	}
	c, err := h.store.Settle(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), req, actor(r))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": c, "message": MoneyStatusLabels[c.MoneyStatus]})
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	if err := h.store.Delete(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), actor(r)); err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم حذف الحالة"})
}

// Quote answers the return window with the case's money as the server computes it; nothing is saved.
func (h *Handler) Quote(w http.ResponseWriter, r *http.Request) {
	var req QuoteRequest
	if err := httpx.DecodeJSON(r, &req, 256<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الحالة غير صالحة.", nil)
		return
	}
	m, errs, err := h.store.Quote(r.Context(), auth.TenantID(r), req)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": map[string]any{"money": m, "errors": errs}})
}
