package whatsapp

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/httpx"
)

// Handler serves the WhatsApp link screen (Settings > order confirmation): QR, status, unlink.
type Handler struct{ client *Client }

// NewHandler returns the WhatsApp link handler.
func NewHandler(client *Client) *Handler { return &Handler{client: client} }

// Routes mounts the endpoints under /api/v1/admin (owner only: it changes the store's number).
func (h *Handler) Routes(r chi.Router) {
	r.Post("/whatsapp/link", h.Link)
	r.Get("/whatsapp/status", h.Status)
	r.Delete("/whatsapp/link", h.Unlink)
}

const unavailable = "خدمة واتساب غير متاحة الآن. حاول مرة أخرى بعد قليل."

func (h *Handler) Link(w http.ResponseWriter, r *http.Request) {
	out, err := h.client.Link(r.Context(), auth.TenantID(r).String())
	if err != nil {
		httpx.Error(w, http.StatusBadGateway, "whatsapp_unavailable", unavailable, nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

func (h *Handler) Status(w http.ResponseWriter, r *http.Request) {
	out, err := h.client.Status(r.Context(), auth.TenantID(r).String())
	if err != nil {
		httpx.Error(w, http.StatusBadGateway, "whatsapp_unavailable", unavailable, nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

func (h *Handler) Unlink(w http.ResponseWriter, r *http.Request) {
	if err := h.client.Unlink(r.Context(), auth.TenantID(r).String()); err != nil {
		httpx.Error(w, http.StatusBadGateway, "whatsapp_unavailable", unavailable, nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم فصل رقم واتساب"})
}
