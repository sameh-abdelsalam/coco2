package storefront

import (
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/captcha"
	"coco/services/api/internal/orders"
)

// Speed says something about the buyer on our own store pages, not on a merchant's site.
func TestTimedCart(t *testing.T) {
	s := &Service{storeHost: "coco.test"}
	for origin, want := range map[string]bool{"": true, "https://sam.coco.test": true, "https://coco.test": true, "https://shop.com": false, "https://evilcoco.test": false} {
		r := httptest.NewRequest("POST", "/", nil)
		r.Header.Set("Origin", origin)
		if got := s.timedCart(r); got != want {
			t.Errorf("%q: %v", origin, got)
		}
	}
}

// A page cannot say its own buyer passed: only the server's record does.
func TestPageCannotClaimThePass(t *testing.T) {
	h := (&Handler{}).WithCheck(captcha.New(nil))
	for _, said := range []orders.BuyerCheck{orders.CheckPassed, orders.CheckSkipped, "", "anything"} {
		if got := h.buyerCheck(httptest.NewRequest("POST", "/", nil), uuid.New(), said); got != orders.CheckSkipped {
			t.Errorf("%q became %q", said, got)
		}
	}
}
