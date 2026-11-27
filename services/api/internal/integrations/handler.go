package integrations

import (
	"errors"
	"net/http"
	"strconv"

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
	r.Post("/integrations/{id}/settle-invoice", h.SettleInvoice)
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
	it, err := h.store.UpdateSettings(r.Context(), tenantFrom(r), chi.URLParam(r, "id"), req.Enabled, req.Settings)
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

func (h *Handler) SettleInvoice(w http.ResponseWriter, r *http.Request) {
	it, err := h.store.SettleInvoice(r.Context(), tenantFrom(r), chi.URLParam(r, "id"))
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
