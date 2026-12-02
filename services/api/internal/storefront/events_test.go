package storefront

import (
	"net/http"
	"net/http/httptest"
	"testing"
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
