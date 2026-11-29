package integrations

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/httpx"
	"koko/services/api/internal/platform/money"
)

type Handler struct {
	store *PGStore
}

func NewHandler(store *PGStore) *Handler {
	return &Handler{store: store}
}

func (h *Handler) Routes(r chi.Router) {
	r.Get("/integrations", h.List)
	r.Post("/integrations/{id}/install", h.Install)
	r.Post("/integrations/{id}/uninstall", h.Uninstall)
	r.Put("/integrations/{id}/settings", h.UpdateSettings)
	r.Put("/integrations/{id}/billing", h.UpdateBilling)
	r.Post("/integrations/shipping", h.AddCompany)
	r.Delete("/integrations/{id}", h.DeleteCompany)
	r.Get("/integrations/{id}/account", h.Account)
	r.Post("/integrations/{id}/account", h.RecordAccount)
	r.Get("/shipping/quote", h.ShippingQuote)
}

func tenantFrom(r *http.Request) uuid.UUID {
	c, _ := auth.ClaimsFromContext(r.Context())
	id, _ := uuid.Parse(c.TenantID)
	return id
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	kind := r.URL.Query().Get("kind")
	list, err := h.store.List(r.Context(), tenantFrom(r), kind)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

func (h *Handler) Install(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Kind     string              `json:"kind"`
		Name     string              `json:"name"`
		Settings IntegrationSettings `json:"settings"`
	}
	if err := httpx.DecodeJSON(r, &req, 512<<10); err != nil || req.Kind == "" || req.Name == "" {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات التطبيق غير صالحة.", nil)
		return
	}
	it, err := h.store.Install(r.Context(), tenantFrom(r), chi.URLParam(r, "id"), req.Kind, req.Name, req.Settings)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": it})
}

func (h *Handler) Uninstall(w http.ResponseWriter, r *http.Request) {
	err := h.store.Uninstall(r.Context(), tenantFrom(r), chi.URLParam(r, "id"))
	if errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
		return
	}
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) UpdateSettings(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Enabled  bool                `json:"enabled"`
		Settings IntegrationSettings `json:"settings"`
	}
	if err := httpx.DecodeJSON(r, &req, 512<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الإعدادات غير صالحة.", nil)
		return
	}
	if req.Settings.Billing != nil {
		if errs := req.Settings.Billing.Validate(); len(errs) > 0 {
			httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع طريقة الدفع لشركة الشحن.", errs)
			return
		}
	}
	it, err := h.store.UpdateSettings(r.Context(), tenantFrom(r), chi.URLParam(r, "id"), req.Enabled, req.Settings)
	var cov *CoverageError
	if errors.As(err, &cov) {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "بعض المحافظات تشحنها طريقة أخرى. أوقفها هناك أولًا.", coverageErrors(cov))
		return
	}
	if errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
		return
	}
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": it})
}

// Account lists the latest movements on a shipping company's account.
func (h *Handler) Account(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.Account(r.Context(), tenantFrom(r), chi.URLParam(r, "id"), 100)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

// RecordAccount records a top-up, a payment or a correction on a shipping company's account.
func (h *Handler) RecordAccount(w http.ResponseWriter, r *http.Request) {
	var req AccountAction
	if err := httpx.DecodeJSON(r, &req, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الحركة غير صالحة.", nil)
		return
	}
	if len(req.Reference) > 120 || len(req.Note) > 500 || len(req.Channel) > 40 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "النص أطول من المسموح.", nil)
		return
	}
	c, _ := auth.ClaimsFromContext(r.Context())
	it, err := h.store.RecordAccount(r.Context(), tenantFrom(r), chi.URLParam(r, "id"), req, c.Name)
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
	case errors.Is(err, ErrAccount):
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "هذه الحركة لا تناسب طريقة الدفع لهذه الشركة، أو المبلغ غير صحيح.", nil)
	case err != nil:
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
	default:
		httpx.JSON(w, http.StatusOK, map[string]any{"data": it})
	}
}

func (h *Handler) ShippingQuote(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	carrier := q.Get("carrier")
	gov := q.Get("governorate")
	area := q.Get("area")
	payOnDelivery := q.Get("payOnDelivery") == "true"
	totalEGP, _ := strconv.ParseFloat(q.Get("productsTotal"), 64)

	it, err := h.store.Get(r.Context(), tenantFrom(r), carrier)
	if errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
		return
	}
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	res := ShippingQuote(it, gov, money.FromEGP(totalEGP), payOnDelivery, area)
	httpx.JSON(w, http.StatusOK, map[string]any{"data": res})
}

// coverageErrors keys each taken governorate as "rate:<name>", the field the dashboard shows
// the message under.
func coverageErrors(cov *CoverageError) map[string]string {
	out := map[string]string{}
	for gov, other := range cov.Taken {
		out["rate:"+gov] = "تشحنها " + other + ". أوقفها هناك أولًا."
	}
	return out
}

// AddCompany adds a shipping company the merchant deals with by hand.
func (h *Handler) AddCompany(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name string `json:"name"`
	}
	if err := httpx.DecodeJSON(r, &req, 4<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الشركة غير صالحة.", nil)
		return
	}
	name := strings.TrimSpace(req.Name)
	if name == "" || len([]rune(name)) > 80 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "اكتب اسم شركة الشحن.", map[string]string{"name": "اكتب اسم شركة الشحن."})
		return
	}
	it, err := h.store.AddCompany(r.Context(), tenantFrom(r), name)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": it})
}

// DeleteCompany removes a shipping company that has no orders being prepared or on their way.
func (h *Handler) DeleteCompany(w http.ResponseWriter, r *http.Request) {
	open, err := h.store.DeleteCompany(r.Context(), tenantFrom(r), chi.URLParam(r, "id"))
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", "شركة الشحن غير موجودة.", nil)
	case errors.Is(err, ErrOpenShipments):
		httpx.Error(w, http.StatusConflict, "conflict", "لدى الشركة "+strconv.Itoa(open)+" طلب قيد التجهيز أو الشحن. انقلها إلى جهة أخرى أو انتظر وصولها، ثم احذف الشركة.", nil)
	case err != nil:
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// UpdateBilling saves a shipping company's billing mode and its settings on their own.
func (h *Handler) UpdateBilling(w http.ResponseWriter, r *http.Request) {
	var req ShippingBilling
	if err := httpx.DecodeJSON(r, &req, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات المحاسبة غير صالحة.", nil)
		return
	}
	if errs := req.Validate(); len(errs) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع طريقة الدفع لشركة الشحن.", errs)
		return
	}
	it, err := h.store.UpdateBilling(r.Context(), tenantFrom(r), chi.URLParam(r, "id"), req)
	if errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusNotFound, "not_found", "شركة الشحن غير موجودة.", nil)
		return
	}
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": it})
}
