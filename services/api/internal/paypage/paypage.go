// Package paypage serves the customer's payment page (owner, 2026-11-26): GET /pay/{token} is the
// page itself (one HTML file, no login), and under /api/v1/pay/{token} the page reads the order's
// amount, wallet numbers and state, and sends the transaction number. The token is the order's
// secret link (orders.payLink); the page never shows the customer's details.
package paypage

import (
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"errors"
	"net/http"
	"path"
	"time"

	"github.com/go-chi/chi/v5"

	"coco/services/api/internal/events"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/ratelimit"
)

//go:embed page.html
var page []byte

// The platform font (Thmanyah Sans, owner 2026-12-04): the owner's files, Regular and Medium only.
//
//go:embed fonts/*.woff2
var fonts embed.FS

type Handler struct {
	orders  *orders.Store
	limiter ratelimit.Limiter
	hub     *events.Hub
}

func NewHandler(o *orders.Store, l ratelimit.Limiter) *Handler {
	return &Handler{orders: o, limiter: l}
}

// WithLive lets the page follow its order without asking again and again.
func (h *Handler) WithLive(hub *events.Hub) *Handler {
	h.hub = hub
	return h
}

// PageRoute serves the page at /pay/{token} (outside /api/v1).
func (h *Handler) PageRoute(r chi.Router) {
	r.Get("/pay/{token}", h.page)
	r.Get("/pay/fonts/{file}", serveFont)
}

func serveFont(w http.ResponseWriter, r *http.Request) {
	b, err := fonts.ReadFile("fonts/" + path.Base(chi.URLParam(r, "file")))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "font/woff2")
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	_, _ = w.Write(b)
}

// Routes serves the page's data under /api/v1.
func (h *Handler) Routes(r chi.Router) {
	r.Get("/pay/{token}", h.info)
	r.Post("/pay/{token}/reference", h.reference)
	r.Get("/pay/{token}/live", h.live)
}

// live tells the page that its order changed (events.ServeGuest); the page then reads info again.
func (h *Handler) live(w http.ResponseWriter, r *http.Request) {
	if h.hub == nil || !h.allowed(w, r, "pay-live", 30) {
		return
	}
	tid, orderID, err := h.orders.OrderOfPayLink(r.Context(), chi.URLParam(r, "token"))
	if errors.Is(err, orders.ErrPayLinkNotFound) {
		httpx.Error(w, http.StatusNotFound, "not_found", "رابط الدفع غير صحيح.", nil)
		return
	}
	if err != nil {
		httpx.Internal(w)
		return
	}
	h.hub.ServeGuest(tid.String(), orderID, w, r)
}

func (h *Handler) page(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Robots-Tag", "noindex")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-Frame-Options", "DENY")
	// The page is one inline script and style and talks only to this origin: nothing else may
	// load, frame, or be submitted from it, even if a store-written value ever reached markup.
	w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src 'self'; connect-src 'self'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
	_, _ = w.Write(page)
}

func (h *Handler) allowed(w http.ResponseWriter, r *http.Request, key string, limit int) bool {
	if h.limiter == nil {
		return true
	}
	// Per address and per link: customers behind one NAT do not lock each other out, and
	// guessing references on one order is limited whoever asks.
	sum := sha256.Sum256([]byte(chi.URLParam(r, "token")))
	ok, _, _, err := h.limiter.Allow(r.Context(), key+":"+r.RemoteAddr+":"+hex.EncodeToString(sum[:8]), limit, time.Minute)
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
	w.Header().Set("X-Content-Type-Options", "nosniff")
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
