package whatsapp

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/httpx"
)

// Handler serves the WhatsApp link screen (Settings > order confirmation): QR, status, unlink.
type Handler struct {
	client *Client
	pool   *pgxpool.Pool
	on     bool // Koko Done on (config KOKO_DONE); off: no quick link, status says not linked
}

// NewHandler returns the WhatsApp link handler; the pool lets it refuse the quick link while the
// store confirms through the official connect (one way at a time).
func NewHandler(client *Client, pool *pgxpool.Pool, on bool) *Handler {
	return &Handler{client: client, pool: pool, on: on}
}

// Routes mounts the endpoints under /api/v1/admin (owner only: it changes the store's number).
func (h *Handler) Routes(r chi.Router) {
	r.Post("/whatsapp/link", h.Link)
	r.Get("/whatsapp/status", h.Status)
	r.Delete("/whatsapp/link", h.Unlink)
}

const unavailable = "خدمة واتساب غير متاحة الآن. حاول مرة أخرى بعد قليل."

const parked = "الربط السريع متوقف. يعمل واتساب بالربط المعتمد من Meta فقط."

func (h *Handler) Link(w http.ResponseWriter, r *http.Request) {
	if !h.on {
		httpx.Error(w, http.StatusGone, "koko_done_parked", parked, nil)
		return
	}
	ctx, tid := r.Context(), auth.TenantID(r)
	var official bool
	if err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM meta_channels WHERE tenant_id = $1 AND confirmations)`, tid).Scan(&official)
	}); err != nil {
		httpx.Internal(w)
		return
	}
	if official {
		httpx.Error(w, http.StatusConflict, "official_on", "التأكيد يعمل بالربط المعتمد من Meta. أوقفه أولًا، ثم استخدم الربط السريع.", nil)
		return
	}
	out, err := h.client.Link(r.Context(), auth.TenantID(r).String())
	if err != nil {
		httpx.Error(w, http.StatusBadGateway, "whatsapp_unavailable", unavailable, nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

func (h *Handler) Status(w http.ResponseWriter, r *http.Request) {
	if !h.on {
		// Parked: no number is linked the quick way. Cart recovery stays off until official
		// marketing templates exist (free text fails outside Meta's 24-hour window).
		httpx.JSON(w, http.StatusOK, map[string]any{"data": map[string]any{"linked": false, "connected": false, "queued": 0}})
		return
	}
	out, err := h.client.Status(r.Context(), auth.TenantID(r).String())
	if err != nil {
		httpx.Error(w, http.StatusBadGateway, "whatsapp_unavailable", unavailable, nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

func (h *Handler) Unlink(w http.ResponseWriter, r *http.Request) {
	if !h.on {
		httpx.Error(w, http.StatusGone, "koko_done_parked", parked, nil)
		return
	}
	if err := h.client.Unlink(r.Context(), auth.TenantID(r).String()); err != nil {
		httpx.Error(w, http.StatusBadGateway, "whatsapp_unavailable", unavailable, nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"message": "تم فصل رقم واتساب"})
}
