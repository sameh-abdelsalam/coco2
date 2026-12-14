package catalog

import (
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/httpx"
)

// Handler serves the categories and products admin API.
type Handler struct {
	store Store
	// Heavy, when set, caps how many bulk deletes one store runs at once (fairshare, plan C6).
	Heavy func(http.Handler) http.Handler
}

// NewHandler returns the catalog handler.
func NewHandler(store Store) *Handler {
	return &Handler{store: store}
}

// Routes mounts the catalog endpoints under /api/v1/admin.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/categories", h.ListCategories)
	r.Post("/categories", h.CreateCategory)
	catBulk := r
	if h.Heavy != nil {
		catBulk = r.With(h.Heavy)
	}
	catBulk.Post("/categories/bulk-delete", h.DeleteCategories)
	r.Put("/categories/{id}", h.UpdateCategory)
	r.Delete("/categories/{id}", h.DeleteCategory)

	r.Get("/products", h.ListProducts)
	r.Post("/products", h.CreateProduct)
	r.Get("/products/{id}", h.GetProduct)
	r.Put("/products/{id}", h.UpdateProduct)
	r.Delete("/products/{id}", h.DeleteProduct)
}

func writeStoreError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
	case errors.Is(err, ErrDuplicate):
		httpx.Error(w, http.StatusConflict, "duplicate", err.Error(), nil)
	default:
		httpx.Internal(w)
	}
}

func (h *Handler) ListCategories(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.ListCategories(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

func (h *Handler) CreateCategory(w http.ResponseWriter, r *http.Request) {
	var req Category
	if err := httpx.DecodeJSON(r, &req, 64<<10); err != nil || strings.TrimSpace(req.Name) == "" || !validCategoryStatus(req.Status) {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات التصنيف غير صالحة.", map[string]string{"name": "اكتب اسم التصنيف."})
		return
	}
	c, err := h.store.CreateCategory(r.Context(), auth.TenantID(r), req)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": c})
}

func (h *Handler) UpdateCategory(w http.ResponseWriter, r *http.Request) {
	var req Category
	if err := httpx.DecodeJSON(r, &req, 64<<10); err != nil || !validCategoryStatus(req.Status) {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات التصنيف غير صالحة.", nil)
		return
	}
	c, err := h.store.UpdateCategory(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"), req)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": c})
}

func (h *Handler) DeleteCategory(w http.ResponseWriter, r *http.Request) {
	if err := h.store.DeleteCategories(r.Context(), auth.TenantID(r), []string{chi.URLParam(r, "id")}); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) DeleteCategories(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs []string `json:"ids"`
	}
	if err := httpx.DecodeJSON(r, &req, 32<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if err := h.store.DeleteCategories(r.Context(), auth.TenantID(r), req.IDs); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) ListProducts(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.ListProducts(r.Context(), auth.TenantID(r))
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list})
}

func (h *Handler) GetProduct(w http.ResponseWriter, r *http.Request) {
	p, err := h.store.GetProduct(r.Context(), auth.TenantID(r), chi.URLParam(r, "id"))
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": p})
}

// validCategoryStatus: a typo'd status must not save and then show (or hide) by accident.
func validCategoryStatus(s string) bool { return s == "" || s == "published" || s == "hidden" }

// Bounds a variant's money and stock may not pass: a price past them overflows the cart
// totals (99 pieces x 50 lines) into negative money, and stock past the column's range
// failed the save as a server error instead of a field message.
const (
	maxVariantPrice = 100_000_000 * 100 // piasters: 100 million EGP
	maxVariantStock = 10_000_000
)

// validateProduct returns one message per field, matching how the dashboard shows errors under each field.
func validateProduct(p Product) map[string]string {
	errs := map[string]string{}
	if p.Status != "" && p.Status != "published" && p.Status != "draft" {
		errs["status"] = "حالة المنتج غير صحيحة."
	}
	if strings.TrimSpace(p.Name) == "" {
		errs["name"] = "اكتب اسم المنتج."
	}
	if strings.TrimSpace(p.Code) == "" {
		errs["code"] = "اكتب كود المنتج."
	}
	if len(p.Variants) == 0 {
		errs["variants"] = "أضف سعر المنتج وكميته."
	}
	seenID := map[string]bool{}
	for _, v := range p.Variants {
		if v.Price <= 0 {
			errs["variants"] = "سعر البيع يجب أن يكون أكبر من صفر."
		}
		if v.Price > maxVariantPrice {
			errs["variants"] = "سعر البيع أكبر من المسموح."
		}
		if v.CompareAtPrice != nil && (*v.CompareAtPrice < 0 || *v.CompareAtPrice > maxVariantPrice) {
			errs["variants"] = "السعر قبل الخصم غير صحيح."
		}
		if v.CostPrice != nil && (*v.CostPrice < 0 || *v.CostPrice > maxVariantPrice) {
			errs["variants"] = "سعر التكلفة غير صحيح."
		}
		if v.Stock < 0 {
			errs["variants"] = "الكمية لا يمكن أن تكون سالبة."
		}
		if v.Stock > maxVariantStock {
			errs["variants"] = "الكمية أكبر من المسموح."
		}
		if id := strings.TrimSpace(v.ID); id != "" {
			if seenID[id] {
				errs["variants"] = "متغير مكرر في المنتج."
			}
			seenID[id] = true
		}
	}
	if p.Shipping != nil {
		for _, dim := range []*float64{p.Shipping.Weight, p.Shipping.Length, p.Shipping.Width, p.Shipping.Height} {
			if dim != nil && *dim < 0 {
				errs["shipping"] = "وزن المنتج وأبعاده لا يمكن أن تكون سالبة."
			}
		}
	}
	return errs
}

func (h *Handler) CreateProduct(w http.ResponseWriter, r *http.Request) {
	var req Product
	if err := httpx.DecodeJSON(r, &req, 256<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات المنتج غير صالحة.", nil)
		return
	}
	if errs := validateProduct(req); len(errs) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "راجع الحقول المطلوبة.", errs)
		return
	}
	p, err := h.store.CreateProduct(WithActor(r.Context(), actorOf(r)), auth.TenantID(r), req)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": p})
}

func (h *Handler) UpdateProduct(w http.ResponseWriter, r *http.Request) {
	var req Product
	if err := httpx.DecodeJSON(r, &req, 256<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات المنتج غير صالحة.", nil)
		return
	}
	if errs := validateProduct(req); len(errs) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "راجع الحقول المطلوبة.", errs)
		return
	}
	p, err := h.store.UpdateProduct(WithActor(r.Context(), actorOf(r)), auth.TenantID(r), chi.URLParam(r, "id"), req)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": p})
}

func (h *Handler) DeleteProduct(w http.ResponseWriter, r *http.Request) {
	if err := h.store.DeleteProduct(r.Context(), auth.TenantID(r), chi.URLParam(r, "id")); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
