package platformadmin

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/billing"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/httpx"
)

// Handler serves /api/v1/platform/*.
type Handler struct {
	auth  *Auth
	store *billing.Store
	log   *slog.Logger
	hub   *events.Hub
	// images deletes a deleted store's images (nil: image storage off).
	images billing.ObjectDeleter
}

// Live turns on the panel's live stream (GET /platform/events): new stores, payments, status
// changes and design requests show without a reload.
func (h *Handler) Live(hub *events.Hub) { h.hub = hub }

func (h *Handler) events(w http.ResponseWriter, r *http.Request) {
	if h.hub == nil {
		http.NotFound(w, r)
		return
	}
	email, _ := r.Context().Value(emailKey{}).(string)
	h.hub.ServeSSE(events.Platform.String(), email, func(string, string) bool { return true }, w, r)
}

func NewHandler(a *Auth, store *billing.Store, log *slog.Logger) *Handler {
	return &Handler{auth: a, store: store, log: log}
}

// Routes mounts under /api/v1/platform. Nothing here is reachable with a merchant sign-in.
func (h *Handler) Routes(r chi.Router) {
	r.Use(noStore)
	r.Post("/auth/code", h.auth.sendCode)
	r.Post("/auth/password", h.auth.setPassword)
	r.Post("/auth/login", h.auth.login)
	r.Post("/auth/logout", h.auth.logout)
	r.Group(func(r chi.Router) {
		r.Use(h.auth.require)
		r.Get("/me", h.me)
		r.Get("/events", h.events)
		r.Get("/overview", h.overview)
		r.Get("/stores", h.stores)
		r.Get("/stores/{id}", h.storeDetails)
		r.Post("/stores/{id}/payments/{pid}/refund", h.refund)
		r.Post("/stores/{id}/status", h.setStatus)
		r.Post("/stores/{id}/activate", h.activate)
		r.Post("/stores/{id}/trial", h.trial)
		r.Delete("/stores/{id}", h.deleteStore)
		r.Post("/stores/{id}/block", h.block)
		r.Post("/stores/{id}/unblock", h.unblock)
		r.Get("/payments", h.payments)
		r.Get("/design-requests", h.designRequests)
		r.Post("/design-requests/{store}/{id}", h.answerDesign)
		r.Get("/settings", h.settings)
		r.Put("/settings", h.saveSettings)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		next.ServeHTTP(w, r)
	})
}

func (h *Handler) fail(w http.ResponseWriter, what string, err error) {
	if errors.Is(err, billing.ErrNoRequest) {
		httpx.Error(w, http.StatusNotFound, "not_found", "الطلب غير موجود.", nil)
		return
	}
	if errors.Is(err, billing.ErrNoStore) {
		httpx.Error(w, http.StatusNotFound, "not_found", "المتجر غير موجود.", nil)
		return
	}
	if errors.Is(err, billing.ErrStoreBlocked) {
		httpx.Error(w, http.StatusConflict, "store_blocked", "المتجر محظور، وفك الحظر هو الطريق لفتحه.", nil)
		return
	}
	if errors.Is(err, billing.ErrPlanRunning) {
		httpx.Error(w, http.StatusConflict, "plan_running", "المتجر في اشتراك ما زال ساريًا؛ التجربة المجانية تُفعّل بعد انتهائه أو بعد إيقافه.", nil)
		return
	}
	h.log.Error("platform admin "+what, "err", err)
	httpx.Internal(w)
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	email, _ := r.Context().Value(emailKey{}).(string)
	httpx.JSON(w, http.StatusOK, map[string]string{"email": email})
}

func (h *Handler) overview(w http.ResponseWriter, r *http.Request) {
	o, err := h.store.Overview(r.Context())
	if err != nil {
		h.fail(w, "overview", err)
		return
	}
	httpx.JSON(w, http.StatusOK, o)
}

func listArgs(r *http.Request) (tab, q string, page int) {
	page, _ = strconv.Atoi(r.URL.Query().Get("page"))
	if page < 1 {
		page = 1
	}
	if page > 100000 {
		page = 100000
	}
	q = strings.TrimSpace(r.URL.Query().Get("q"))
	if runes := []rune(q); len(runes) > 100 {
		q = string(runes[:100]) // by letter, so an Arabic search is never cut mid-letter
	}
	return r.URL.Query().Get("tab"), q, page
}

func (h *Handler) stores(w http.ResponseWriter, r *http.Request) {
	tab, q, page := listArgs(r)
	list, total, err := h.store.Stores(r.Context(), tab, q, page)
	if err != nil {
		h.fail(w, "stores", err)
		return
	}
	counts, err := h.store.StoreCounts(r.Context())
	if err != nil {
		h.fail(w, "store counts", err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list, "total": total, "page": page, "pageSize": billing.PageSize, "counts": counts})
}

func (h *Handler) payments(w http.ResponseWriter, r *http.Request) {
	tab, q, page := listArgs(r)
	list, total, err := h.store.Payments(r.Context(), tab, q, page)
	if err != nil {
		h.fail(w, "payments", err)
		return
	}
	counts, err := h.store.PaymentCounts(r.Context())
	if err != nil {
		h.fail(w, "payment counts", err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list, "total": total, "page": page, "pageSize": billing.PageSize, "counts": counts})
}

func storeID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "المتجر غير موجود.", nil)
	}
	return id, err == nil
}

func (h *Handler) setStatus(w http.ResponseWriter, r *http.Request) {
	id, ok := storeID(w, r)
	if !ok {
		return
	}
	var req struct {
		Status string `json:"status"`
	}
	if err := httpx.DecodeJSON(r, &req, 1<<10); err != nil || (req.Status != "active" && req.Status != "suspended") {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	if err := h.store.SetStoreStatus(r.Context(), id, req.Status); err != nil {
		h.fail(w, "store status", err)
		return
	}
	h.log.Info("platform store status", "store", id, "status", req.Status, "by", r.Context().Value(emailKey{}))
	h.logAction(r, id, "status_"+req.Status, "")
	httpx.JSON(w, http.StatusOK, map[string]string{"status": req.Status})
}

// block closes a store for good and bans its owner's phone, email and devices (owner 2026-12-11).
func (h *Handler) block(w http.ResponseWriter, r *http.Request) {
	id, ok := storeID(w, r)
	if !ok {
		return
	}
	if err := h.store.Block(r.Context(), id); err != nil {
		h.fail(w, "block", err)
		return
	}
	h.log.Info("platform store blocked", "store", id, "by", r.Context().Value(emailKey{}))
	h.logAction(r, id, "blocked", "")
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "blocked"})
}

// unblock opens a blocked store again and lifts its bans.
func (h *Handler) unblock(w http.ResponseWriter, r *http.Request) {
	id, ok := storeID(w, r)
	if !ok {
		return
	}
	if err := h.store.Unblock(r.Context(), id); err != nil {
		h.fail(w, "unblock", err)
		return
	}
	h.log.Info("platform store unblocked", "store", id, "by", r.Context().Value(emailKey{}))
	h.logAction(r, id, "unblocked", "")
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "active"})
}

// logAction writes the platform log; the action is already done, so a failed write is only logged.
func (h *Handler) logAction(r *http.Request, id uuid.UUID, action, detail string) {
	by, _ := r.Context().Value(emailKey{}).(string)
	if err := h.store.LogAction(r.Context(), id, action, detail, by); err != nil {
		h.log.Error("platform action log", "store", id, "action", action, "err", err)
	}
}

// setService turns one service on or off for a store (owner 2026-12-11).
// refund records a refund of a paid subscription payment made in EasyKash.
func (h *Handler) refund(w http.ResponseWriter, r *http.Request) {
	id, ok := storeID(w, r)
	if !ok {
		return
	}
	pid, err := uuid.Parse(chi.URLParam(r, "pid"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "الدفعة غير موجودة.", nil)
		return
	}
	var req struct {
		Amount int `json:"amount"`
	}
	if err := httpx.DecodeJSON(r, &req, 1<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	by, _ := r.Context().Value(emailKey{}).(string)
	full, err := h.store.Refund(r.Context(), id, pid, req.Amount, by)
	if errors.Is(err, billing.ErrRefund) {
		msg := "المبلغ أكبر من المتبقي للاسترداد، أو الدفعة غير مدفوعة."
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", msg, map[string]string{"amount": msg})
		return
	}
	if err != nil {
		h.fail(w, "refund", err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"full": full})
}

// storeDetails is everything about one store, for support (owner 2026-12-11).
func (h *Handler) storeDetails(w http.ResponseWriter, r *http.Request) {
	id, ok := storeID(w, r)
	if !ok {
		return
	}
	d, err := h.store.Details(r.Context(), id)
	if err != nil {
		h.fail(w, "store details", err)
		return
	}
	httpx.JSON(w, http.StatusOK, d)
}

func (h *Handler) activate(w http.ResponseWriter, r *http.Request) {
	id, ok := storeID(w, r)
	if !ok {
		return
	}
	var req struct {
		Plan string `json:"plan"`
	}
	if err := httpx.DecodeJSON(r, &req, 1<<10); err != nil || (req.Plan != "3m" && req.Plan != "6m" && req.Plan != "9m") {
		msg := "اختر خطة الاشتراك."
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", msg, map[string]string{"plan": msg})
		return
	}
	until, err := h.store.Activate(r.Context(), id, req.Plan)
	if err != nil {
		h.fail(w, "activate", err)
		return
	}
	h.log.Info("platform store activated", "store", id, "plan", req.Plan, "by", r.Context().Value(emailKey{}))
	h.logAction(r, id, "activated", req.Plan)
	httpx.JSON(w, http.StatusOK, map[string]any{"paidUntil": until})
}

// trial gives a store a free trial: whole days (1 to 90), or minutes (1 to 1440) to try the end.
func (h *Handler) trial(w http.ResponseWriter, r *http.Request) {
	id, ok := storeID(w, r)
	if !ok {
		return
	}
	var req struct {
		Amount int    `json:"amount"`
		Unit   string `json:"unit"` // days | minutes
	}
	err := httpx.DecodeJSON(r, &req, 1<<10)
	length, unit := time.Duration(req.Amount)*24*time.Hour, "days"
	if req.Unit == "minutes" {
		length, unit = time.Duration(req.Amount)*time.Minute, "minutes"
	}
	if err != nil || (req.Unit != "days" && req.Unit != "minutes") || req.Amount < 1 || (unit == "days" && req.Amount > 90) || (unit == "minutes" && req.Amount > 1440) {
		msg := "اكتب مدة صحيحة: من 1 إلى 90 يومًا، أو من 1 إلى 1440 دقيقة."
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", msg, map[string]string{"amount": msg})
		return
	}
	until, err := h.store.GiveTrial(r.Context(), id, length)
	if err != nil {
		h.fail(w, "trial", err)
		return
	}
	h.logAction(r, id, "trial", strconv.Itoa(req.Amount)+" "+unit)
	httpx.JSON(w, http.StatusOK, map[string]any{"paidUntil": until})
}

// Images is where the stores' images are kept; a deleted store's go too (nil: storage off).
func (h *Handler) Images(d billing.ObjectDeleter) { h.images = d }

// deleteStore deletes a store with all its data here, at once.
func (h *Handler) deleteStore(w http.ResponseWriter, r *http.Request) {
	id, ok := storeID(w, r)
	if !ok {
		return
	}
	by, _ := r.Context().Value(emailKey{}).(string)
	if err := h.store.DeleteStore(r.Context(), id, h.images, by); err != nil {
		h.fail(w, "delete store", err)
		return
	}
	h.log.Info("platform store deleted", "store", id, "by", by)
	events.Publish(events.Platform, "stores.changed", nil)
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) settings(w http.ResponseWriter, r *http.Request) {
	p, err := h.store.Prices(r.Context())
	if err != nil {
		h.fail(w, "settings", err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"prices": p})
}

func (h *Handler) saveSettings(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Prices map[string]int `json:"prices"`
	}
	if err := httpx.DecodeJSON(r, &req, 1<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	fields := map[string]string{}
	for id := range req.Prices {
		if id != "3m" && id != "6m" && id != "9m" {
			fields[id] = "خطة غير معروفة."
		}
	}
	for _, id := range []string{"3m", "6m", "9m"} {
		if p := req.Prices[id]; p < 1 || p > 1_000_000 {
			fields[id] = "اكتب سعرًا من 1 إلى 1000000 ج.م."
		}
	}
	if len(fields) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", "راجع الأسعار.", fields)
		return
	}
	if err := h.store.SetPrices(r.Context(), req.Prices); err != nil {
		h.fail(w, "save settings", err)
		return
	}
	h.log.Info("platform prices", "prices", req.Prices, "by", r.Context().Value(emailKey{}))
	httpx.JSON(w, http.StatusOK, map[string]any{"prices": req.Prices})
}

func (h *Handler) designRequests(w http.ResponseWriter, r *http.Request) {
	tab, q, page := listArgs(r)
	list, total, err := h.store.AllDesignRequests(r.Context(), tab, q, page)
	if err != nil {
		h.fail(w, "design requests", err)
		return
	}
	counts, err := h.store.DesignCounts(r.Context())
	if err != nil {
		h.fail(w, "design counts", err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": list, "total": total, "page": page, "pageSize": billing.PageSize, "counts": counts})
}

func (h *Handler) answerDesign(w http.ResponseWriter, r *http.Request) {
	tid, err1 := uuid.Parse(chi.URLParam(r, "store"))
	id, err2 := uuid.Parse(chi.URLParam(r, "id"))
	if err1 != nil || err2 != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "الطلب غير موجود.", nil)
		return
	}
	var req struct {
		Status string `json:"status"`
		Reply  string `json:"reply"`
	}
	if err := httpx.DecodeJSON(r, &req, 8<<10); err != nil || !billing.ValidDesignStatus(req.Status) {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	reply := strings.TrimSpace(req.Reply)
	if len([]rune(reply)) > 1000 {
		msg := "الرد 1000 حرف على الأكثر."
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_error", msg, map[string]string{"reply": msg})
		return
	}
	if err := h.store.AnswerDesignRequest(r.Context(), tid, id, req.Status, reply); err != nil {
		h.fail(w, "answer design", err)
		return
	}
	h.log.Info("platform design request", "store", tid, "request", id, "status", req.Status, "by", r.Context().Value(emailKey{}))
	httpx.JSON(w, http.StatusOK, map[string]string{"status": req.Status, "reply": reply})
}
