package pricing

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/httpx"
)

// Handler answers the create-order page's price questions.
type Handler struct {
	pool   *pgxpool.Pool
	pricer *OrderPricer
}

// NewHandler returns the quote handler.
func NewHandler(pool *pgxpool.Pool, pricer *OrderPricer) *Handler {
	return &Handler{pool: pool, pricer: pricer}
}

// Routes mounts POST /api/v1/admin/orders/quote.
func (h *Handler) Routes(r chi.Router) {
	r.Post("/orders/quote", h.Quote)
}

// Quote prices what the merchant chose so far on the create-order page: the same answer the
// server saves when the order is created, so the page never shows an amount of its own.
func (h *Handler) Quote(w http.ResponseWriter, r *http.Request) {
	var req orders.CreateRequest
	if err := httpx.DecodeJSON(r, &req, 256<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات الطلب غير صالحة.", nil)
		return
	}
	var q OrderQuote
	err := db.WithTenantTx(r.Context(), h.pool, auth.TenantID(r), func(tx pgx.Tx) error {
		var err error
		q, err = h.pricer.QuoteInTx(r.Context(), tx, auth.TenantID(r), req)
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": q})
}
