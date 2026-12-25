package storefront

import (
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/captcha"
	"coco/services/api/internal/orders"
)

// A page cannot say its own buyer passed: only the server's record does.
func TestPageCannotClaimThePass(t *testing.T) {
	h := (&Handler{}).WithCheck(captcha.New(nil))
	for _, said := range []orders.BuyerCheck{orders.CheckPassed, orders.CheckSkipped, "", "anything"} {
		if got := h.buyerCheck(httptest.NewRequest("POST", "/", nil), uuid.New(), said); got != orders.CheckSkipped {
			t.Errorf("%q became %q", said, got)
		}
	}
}
