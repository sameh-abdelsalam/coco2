package storefront

import (
	"context"
	"fmt"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
)

// countLimiter counts in memory, like the Redis limiter without expiry.
type countLimiter map[string]int

func (c countLimiter) Allow(_ context.Context, key string, limit int, _ time.Duration) (bool, int, time.Duration, error) {
	c[key]++
	return c[key] <= limit, limit - c[key], time.Minute, nil
}

func (c countLimiter) Count(_ context.Context, key string) (int, error) { return c[key], nil }

// One address may use 30 different phones an hour; the same phone again never counts twice.
func TestPhonesPerAddress(t *testing.T) {
	h := &Handler{limiter: countLimiter{}}
	try := func(phone string) bool {
		r := httptest.NewRequest("PATCH", "/carts/x", nil)
		r.RemoteAddr = "41.1.1.1:5000"
		return h.phoneAllowed(httptest.NewRecorder(), r, CartPatch{Phone: &phone})
	}
	for i := 0; i < phonesPerAddress; i++ {
		phone := fmt.Sprintf("0101234%04d", i)
		for range 2 { // the second use of a phone never counts
			if !try(phone) {
				t.Fatalf("phone %d refused", i)
			}
		}
	}
	if try("01099999999") {
		t.Fatal("phone 31 from one address must be refused")
	}
	if !try("01012340000") {
		t.Fatal("a phone already used must still pass")
	}
}

// The 21st checkout of one browser is held, not refused; another browser on the same address (a
// mobile carrier shares one) is not touched; only a crowd no store has is refused.
func TestCheckoutLimitHoldsFirst(t *testing.T) {
	h := &Handler{limiter: countLimiter{}, svc: &Service{}}
	try := func(browser string) (bool, CheckoutInput) {
		r := httptest.NewRequest("POST", "/carts/x/checkout", nil)
		r.RemoteAddr = "41.1.1.1:5000"
		r.Header.Set("User-Agent", browser)
		var in CheckoutInput
		return h.checkoutAllowed(httptest.NewRecorder(), r, uuid.New(), &in), in
	}
	for i := range browserTries {
		if ok, in := try("phone A"); !ok || len(in.Suspect) != 0 {
			t.Fatalf("try %d: %v %v", i+1, ok, in.Suspect)
		}
	}
	if ok, in := try("phone A"); !ok || len(in.Suspect) != 1 {
		t.Fatalf("past the soft limit: %v %v", ok, in.Suspect)
	}
	if ok, in := try("phone B"); !ok || len(in.Suspect) != 0 {
		t.Fatalf("another buyer behind the same address: %v %v", ok, in.Suspect)
	}
	// A buyer sends one cart twice (the picture check): it counts once.
	cart := uuid.New()
	for range browserTries * 2 {
		r := httptest.NewRequest("POST", "/carts/x/checkout", nil)
		r.RemoteAddr = "41.1.1.1:5000"
		r.Header.Set("User-Agent", "phone C")
		var in CheckoutInput
		if ok := h.checkoutAllowed(httptest.NewRecorder(), r, cart, &in); !ok || len(in.Suspect) != 0 {
			t.Fatalf("the same cart again: %v %v", ok, in.Suspect)
		}
	}
	// A script that changes its browser name every time is held by the address itself.
	held := false
	for i := range addressHolds {
		_, in := try(fmt.Sprintf("browser %d", i))
		held = len(in.Suspect) == 1
	}
	if !held {
		t.Fatal("many tries under changing browsers must be held")
	}
}
