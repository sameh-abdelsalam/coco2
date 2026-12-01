package collections

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/orders"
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
	r.Get("/collections", h.List)
	r.Post("/collections/remit", h.Remit)
	r.Post("/collections/{id}/resolve-short", h.ResolveShort)
}

func tenantFrom(r *http.Request) uuid.UUID {
	c, _ := auth.ClaimsFromContext(r.Context())
	id, _ := uuid.Parse(c.TenantID)
	return id
}

func actorFrom(r *http.Request) orders.Actor {
	c, _ := auth.ClaimsFromContext(r.Context())
	return orders.Actor{Name: c.Name}
}

// List answers one page of the collections list (tab, filters, search, page; counters, tiles and
// holders). Month boundaries are Cairo days.
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	page, err := h.store.ListPage(r.Context(), tenantFrom(r), ParseListParams(r.URL.Query()), time.Now().In(cairo))
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, page)
}

// cairo is the store's time zone (every koko store is in Egypt).
var cairo = func() *time.Location {
	if loc, err := time.LoadLocation("Africa/Cairo"); err == nil {
		return loc
	}
	return time.FixedZone("EET", 2*60*60)
}()

func (h *Handler) Remit(w http.ResponseWriter, r *http.Request) {
	var req struct {
		CollectionIDs []string       `json:"collectionIds"`
		ArrivedAmount money.Piasters `json:"arrivedAmount"`
		Fees          money.Piasters `json:"fees"`
		Reference     string         `json:"reference"`
	}
	if err := httpx.DecodeJSON(r, &req, 64<<10); err != nil || len(req.CollectionIDs) == 0 || len(req.CollectionIDs) > 500 {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات التوريد غير صالحة.", nil)
		return
	}
	if len([]rune(req.Reference)) > 120 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "مرجع التوريد أطول من المسموح.", nil)
		return
	}
	err := h.store.Remit(r.Context(), tenantFrom(r), req.CollectionIDs, req.ArrivedAmount, req.Fees, strings.TrimSpace(req.Reference), actorFrom(r))
	var re *RemitError
	if errors.As(err, &re) {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", re.Message, nil)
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
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) ResolveShort(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Mode string `json:"mode"` // received | fees
	}
	if err := httpx.DecodeJSON(r, &req, 8<<10); err != nil || (req.Mode != "received" && req.Mode != "fees") {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "اختر طريقة تسوية العجز.", nil)
		return
	}
	err := h.store.ResolveShort(r.Context(), tenantFrom(r), chi.URLParam(r, "id"), req.Mode, actorFrom(r))
	if errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusNotFound, "not_found", err.Error(), nil)
		return
	}
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal_error", "حدث خطأ غير متوقع.", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true})
}
