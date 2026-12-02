// Package paypage serves the customer's payment page (owner, 2026-11-26): GET /pay/{token} is the
// page itself (one HTML file, no login), and under /api/v1/pay/{token} the page reads the order's
// amount, wallet numbers and state, and sends the transaction number. The token is the order's
// secret link (orders.payLink); the page never shows the customer's details.
package paypage

import (
	_ "embed"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"koko/services/api/internal/orders"
	"koko/services/api/internal/platform/httpx"
	"koko/services/api/internal/platform/ratelimit"
)

//go:embed page.html
var page []byte

type Handler struct {
	orders  *orders.Store
	limiter ratelimit.Limiter
}

func NewHandler(o *orders.Store, l ratelimit.Limiter) *Handler {
	return &Handler{orders: o, limiter: l}
}

// PageRoute serves the page at /pay/{token} (outside /api/v1).
func (h *Handler) PageRoute(r chi.Router) { r.Get("/pay/{token}", h.page) }

// Routes serves the page's data under /api/v1.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/pay/{token}", h.info)
	r.Post("/pay/{token}/reference", h.reference)
}

func (h *Handler) page(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Robots-Tag", "noindex")
	_, _ = w.Write(page)
}

func (h *Handler) allowed(w http.ResponseWriter, r *http.Request, key string, limit int) bool {
	if h.limiter == nil {
		return true
	}
	ok, _, _, err := h.limiter.Allow(r.Context(), key+":"+r.RemoteAddr, limit, time.Minute)
	if err == nil && !ok {
		httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "محاولات كثيرة. انتظر دقيقة ثم حاول مجددًا.", nil)
		return false
	}
	return true
}

func (h *Handler) info(w http.ResponseWriter, r *http.Request) {
	if !h.allowed(w, r, "pay-info", 60) {
		return
	}
	info, err := h.orders.PayInfoByToken(r.Context(), chi.URLParam(r, "token"))
	if errors.Is(err, orders.ErrPayLinkNotFound) {
		httpx.Error(w, http.StatusNotFound, "not_found", "رابط الدفع غير صحيح.", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, info)
}

func (h *Handler) reference(w http.ResponseWriter, r *http.Request) {
	if !h.allowed(w, r, "pay-ref", 10) {
		return
	}
	var req struct {
		Reference   string `json:"reference"`
		SenderPhone string `json:"senderPhone"`
	}
	if err := httpx.DecodeJSON(r, &req, 2<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	err := h.orders.SubmitPayReference(r.Context(), chi.URLParam(r, "token"), req.Reference, req.SenderPhone)
	var se *orders.StepError
	switch {
	case errors.Is(err, orders.ErrPayLinkNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", "رابط الدفع غير صحيح.", nil)
	case errors.As(err, &se):
		httpx.Error(w, http.StatusUnprocessableEntity, "refused", se.Message, map[string]string{"reference": se.Message})
	case err != nil:
		httpx.Internal(w)
	default:
		info, err := h.orders.PayInfoByToken(r.Context(), chi.URLParam(r, "token"))
		if err != nil {
			httpx.Internal(w)
			return
		}
		httpx.JSON(w, http.StatusOK, info)
	}
}
