package storefront

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
)

// A cart answer is private (no-store) even when it is an error, and cart writes stop at
// 120 in 10 minutes from one address, so coupon guessing through cart patches is bounded.
func TestCartRoutesPrivateAndLimited(t *testing.T) {
	h := &Handler{limiter: countLimiter{}}
	r := chi.NewRouter()
	h.Routes(r)
	var last *httptest.ResponseRecorder
	for i := 0; i < 121; i++ {
		req := httptest.NewRequest(http.MethodPatch, "/carts/not-a-uuid", nil)
		req.RemoteAddr = "41.1.1.1:5000"
		last = httptest.NewRecorder()
		r.ServeHTTP(last, req)
		if i == 0 && (last.Code != http.StatusNotFound || last.Header().Get("Cache-Control") != "no-store") {
			t.Fatalf("first cart answer: %d %q", last.Code, last.Header().Get("Cache-Control"))
		}
	}
	if last.Code != http.StatusTooManyRequests {
		t.Fatalf("cart write 121 answered %d, want 429", last.Code)
	}
	req := httptest.NewRequest(http.MethodGet, "/carts/not-a-uuid", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("cart read cache header: %q", rec.Header().Get("Cache-Control"))
	}
}
