package integrations

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
)

type Handler struct {
	store *PGStore
	// PayBlock says why the store's phones cannot confirm a transfer now ("" when one can).
	PayBlock func(ctx context.Context, tid uuid.UUID) (string, error)
}

func NewHandler(store *PGStore) *Handler {
	return &Handler{store: store}
}

func (h *Handler) Routes(r chi.Router) {
	r.Get("/integrations", h.List)
	r.Post("/integrations/{id}/install", h.Install)
	r.Post("/integrations/{id}/uninstall", h.Uninstall)
	r.Put("/integrations/{id}/settings", h.UpdateSettings)
	r.Post("/integrations/shipping", h.AddCompany)
	r.Delete("/integrations/{id}", h.DeleteCompany)
	r.Get("/integrations/{id}/account", h.Account)
	r.Post("/integrations/{id}/account", h.RecordAccount)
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
		Enabled  *bool               `json:"enabled"` // left out: on
		Name     string              `json:"name"`
		Settings IntegrationSettings `json:"settings"`
	}
	if err := httpx.DecodeJSON(r, &req, 512<<10); err != nil || !ValidKind(req.Kind) || strings.TrimSpace(req.Name) == "" || len([]rune(req.Name)) > 80 {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات التطبيق غير صالحة.", nil)
		return
	}
	req.Settings.latinDigits()
	if errs := req.Settings.Validate(); len(errs) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع إعدادات التطبيق.", errs)
		return
	}
	if (req.Enabled == nil || *req.Enabled) && h.payBlocked(w, r) {
		return
	}
	it, err := h.store.InstallAs(r.Context(), tenantFrom(r), chi.URLParam(r, "id"), req.Kind, req.Name, req.Enabled == nil || *req.Enabled, req.Settings)
	var cov *CoverageError
	if errors.As(err, &cov) {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "بعض المحافظات تشحنها طريقة أخرى. أوقفها هناك أولًا.", coverageErrors(cov))
		return
	}
	if errors.Is(err, ErrAccountOpen) {
		writeAccountOpen(w)
		return
	}
	if errors.Is(err, ErrAlwaysOn) {
		httpx.Error(w, http.StatusConflict, "always_on", "الدفع عند الاستلام مفعّل دائمًا ولا يمكن إيقافه.", nil)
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

func (h *Handler) Uninstall(w http.ResponseWriter, r *http.Request) {
	open, err := h.store.Uninstall(r.Context(), tenantFrom(r), chi.URLParam(r, "id"))
	if errors.Is(err, ErrAccountOpen) {
		httpx.Error(w, http.StatusConflict, "account_open", "حساب الشركة فيه رصيد أو مبلغ مستحق. سوِّه أولًا (دفعة أو تصحيح إلى صفر)، ثم ألغِ التثبيت.", nil)
		return
	}
	if errors.Is(err, ErrOpenShipments) {
		httpx.Error(w, http.StatusConflict, "conflict", "لدى هذه الطريقة "+strconv.Itoa(open)+" طلب قيد التجهيز أو الشحن. انقلها إلى جهة أخرى أو انتظر وصولها، ثم ألغِ التثبيت.", nil)
		return
	}
	if errors.Is(err, ErrOpenTransfers) {
		httpx.Error(w, http.StatusConflict, "conflict", "عدد الطلبات التي تنتظر تحويلًا أو تأخر تحويلها: "+strconv.Itoa(open)+". أنهِ هذه الطلبات أولًا (تأكيد المبلغ أو الإلغاء)، ثم ألغِ تثبيت كوكو باي.", nil)
		return
	}
	if errors.Is(err, ErrAlwaysOn) {
		httpx.Error(w, http.StatusConflict, "always_on", "الدفع عند الاستلام مفعّل دائمًا ولا يمكن إيقافه.", nil)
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
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) UpdateSettings(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Enabled  bool                 `json:"enabled"`
		Settings *IntegrationSettings `json:"settings"` // left out: only on/off changes (the card switch)
	}
	if err := httpx.DecodeJSON(r, &req, 512<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الإعدادات غير صالحة.", nil)
		return
	}
	if req.Enabled && h.payBlocked(w, r) {
		return
	}
	var it Integration
	var err error
	if req.Settings == nil {
		it, err = h.store.SetEnabled(r.Context(), tenantFrom(r), chi.URLParam(r, "id"), req.Enabled)
	} else {
		req.Settings.latinDigits()
		if errs := req.Settings.Validate(); len(errs) > 0 {
			httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "راجع الإعدادات المحددة.", errs)
			return
		}
		it, err = h.store.UpdateSettings(r.Context(), tenantFrom(r), chi.URLParam(r, "id"), req.Enabled, *req.Settings)
	}
	var cov *CoverageError
	if errors.As(err, &cov) {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "بعض المحافظات تشحنها طريقة أخرى. أوقفها هناك أولًا.", coverageErrors(cov))
		return
	}
	if errors.Is(err, ErrAccountOpen) {
		writeAccountOpen(w)
		return
	}
	if errors.Is(err, ErrAlwaysOn) {
		httpx.Error(w, http.StatusConflict, "always_on", "الدفع عند الاستلام مفعّل دائمًا ولا يمكن إيقافه.", nil)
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

// payBlocked refuses turning CoCo Pay on while no phone can confirm a transfer, and answers the request
// (owner, 2027-01-02: the server too, not the dashboard alone). A store already showing it may change it
// while its phone is away.
func (h *Handler) payBlocked(w http.ResponseWriter, r *http.Request) bool {
	if chi.URLParam(r, "id") != TransferID || h.PayBlock == nil {
		return false
	}
	tid := tenantFrom(r)
	it, err := h.store.Get(r.Context(), tid, TransferID)
	if err == nil && it.Installed && it.Enabled {
		return false
	}
	if err != nil && !errors.Is(err, ErrNotFound) {
		httpx.Internal(w)
		return true
	}
	why, err := h.PayBlock(r.Context(), tid)
	if err != nil {
		slog.Error("pay phones", "tenant", tid, "error", err)
		httpx.Error(w, http.StatusBadGateway, "pay_unknown", "تعذّر التحقق من هاتف كوكو باي. حاول مرة أخرى.", nil)
		return true
	}
	if why != "" {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", why, map[string]string{"enabled": why})
	}
	return why != ""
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
	if len([]rune(req.Reference)) > 120 || len([]rune(req.Note)) > 500 || len([]rune(req.Channel)) > 40 {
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
	case errors.Is(err, ErrAccountOpen):
		httpx.Error(w, http.StatusConflict, "conflict", "حساب الشركة فيه رصيد أو مبلغ مستحق. سوِّه من صفحة التحصيلات أولًا، ثم احذف الشركة.", nil)
	case err != nil:
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// writeAccountOpen refuses a payment mode change while the company account still holds money or a debt.
func writeAccountOpen(w http.ResponseWriter) {
	httpx.Error(w, http.StatusConflict, "account_open", "حساب الشركة فيه رصيد أو مبلغ مستحق. سوِّه أولًا (دفعة أو تصحيح إلى صفر)، ثم غيّر طريقة الدفع.", nil)
}
