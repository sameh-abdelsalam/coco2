package storefront

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/ads"
)

func TestClientIP(t *testing.T) {
	for remote, want := range map[string]string{
		"1.2.3.4:5678":  "1.2.3.4", // a direct connection's address carries a port
		"[::1]:8080":    "::1",     // IPv6 kept its port and bracket before this test
		"1.2.3.4":       "1.2.3.4", // RealIP writes the forwarded address bare
		"::1":           "::1",
		"[2001:db8::1]": "2001:db8::1",
	} {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.RemoteAddr = remote
		if got := clientIP(r); got != want {
			t.Errorf("clientIP(%q) = %q, want %q", remote, got, want)
		}
	}
}

// An event value or item price that is negative or absurd is refused before it reaches
// the ad platforms as the store's own numbers.
func TestRecordEventRefusesBadValues(t *testing.T) {
	s := &Service{}
	for _, in := range []StoreEvent{
		{Name: ads.AddToCart, EventID: "e1", Value: -5},
		{Name: ads.AddToCart, EventID: "e1", Value: 1e12},
		{Name: ads.AddToCart, EventID: "e1", Items: []ads.Item{{ID: "p1", Price: -1, Quantity: 1}}},
		{Name: ads.AddToCart, EventID: "e1", Items: []ads.Item{{ID: "p1", Price: 10, Quantity: 100}}},
	} {
		if err := s.RecordEvent(context.Background(), uuid.New(), in, "", ""); !errors.Is(err, ErrBadEvent) {
			t.Errorf("%+v: err = %v, want ErrBadEvent", in, err)
		}
	}
}
