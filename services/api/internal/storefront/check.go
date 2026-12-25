package storefront

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/captcha"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/storekeys"
)

// The picture check at the order button (internal/captcha): checkout answers check_needed for a
// doubted order, the page shows the picture, then sends the same checkout again.

// WithCheck turns the picture check on; without it a doubted order is only held.
func (h *Handler) WithCheck(c *captcha.Checker) *Handler {
	h.check = c
	return h
}

func checkKey(r *http.Request, cart uuid.UUID) string {
	return storekeys.TenantID(r).String() + ":" + cart.String()
}

// buyerCheck is what the order engine is told. The page only says it can show the check or that the
// buyer skipped it; whether it was solved is read here. With Redis down nobody is asked.
func (h *Handler) buyerCheck(r *http.Request, cart uuid.UUID, said orders.BuyerCheck) orders.BuyerCheck {
	if h.check == nil || said != orders.CheckAsk {
		return orders.CheckSkipped
	}
	passed, err := h.check.Passed(r.Context(), checkKey(r, cart))
	switch {
	case err != nil:
		return orders.CheckSkipped
	case passed:
		return orders.CheckPassed
	}
	return orders.CheckAsk
}

func (h *Handler) checkPicture(w http.ResponseWriter, r *http.Request) {
	cart, err := uuid.Parse(chi.URLParam(r, "id"))
	var in struct {
		Light bool `json:"light"`
	}
	if err != nil || httpx.DecodeJSON(r, &in, 1<<10) != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "طلب غير صالح.", nil)
		return
	}
	if h.check == nil {
		writeCheckError(w, captcha.ErrEnough)
		return
	}
	p, err := h.check.Picture(r.Context(), checkKey(r, cart), in.Light)
	if err != nil {
		writeCheckError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, p)
}

func (h *Handler) checkAnswer(w http.ResponseWriter, r *http.Request) {
	cart, err := uuid.Parse(chi.URLParam(r, "id"))
	var in struct {
		X     int    `json:"x"`
		Nonce string `json:"nonce"`
	}
	if err != nil || httpx.DecodeJSON(r, &in, 1<<10) != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "طلب غير صالح.", nil)
		return
	}
	if h.check == nil {
		writeCheckError(w, captcha.ErrGone)
		return
	}
	a, err := h.check.Check(r.Context(), checkKey(r, cart), chi.URLParam(r, "check"), in.X, in.Nonce)
	if err != nil {
		writeCheckError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, a)
}

func writeCheckError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, captcha.ErrGone):
		httpx.Error(w, http.StatusGone, "check_ended", "انتهت صلاحية الصورة.", nil)
	case errors.Is(err, captcha.ErrEnough):
		httpx.Error(w, http.StatusTooManyRequests, "check_enough", "لا توجد صور أخرى لهذه السلة.", nil)
	default:
		httpx.Internal(w)
	}
}
