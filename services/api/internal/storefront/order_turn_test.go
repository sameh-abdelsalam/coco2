package storefront

import (
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
)

// In a rush on one store the order past its places is told to come back (the page sends it again
// by itself), another store's order passes until all stores hold their share, and a place that comes
// free is used.
func TestOrderTurn(t *testing.T) {
	defer func(d time.Duration) { checkoutWait = d }(checkoutWait)
	checkoutWait = 20 * time.Millisecond
	h := NewHandler(nil, nil)
	busy, other := uuid.New(), uuid.New()
	ask := func(tid uuid.UUID) (func(), *httptest.ResponseRecorder) {
		w := httptest.NewRecorder()
		return h.orderTurn(w, httptest.NewRequest("POST", "/", nil), tid), w
	}
	var leave func()
	for range 4 {
		if leave, _ = ask(busy); leave == nil {
			t.Fatal("a free place was refused")
		}
	}
	if again, w := ask(busy); again != nil || w.Code != 503 || w.Header().Get("Retry-After") == "" {
		t.Fatalf("past the places: got a place %v, code %d", again != nil, w.Code)
	}
	for range 2 {
		if l, _ := ask(other); l == nil {
			t.Fatal("another store waited for a busy one")
		}
	}
	if l, w := ask(uuid.New()); l != nil || w.Code != 503 {
		t.Fatal("orders took the database places kept for everything else")
	}
	leave()
	if l, _ := ask(busy); l == nil {
		t.Fatal("the place that came free was not given")
	}
}
