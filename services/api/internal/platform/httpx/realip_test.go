package httpx

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestRealIPTrustsOnlyLocalNginx(t *testing.T) {
	cases := []struct{ remote, realIP, trueClient, want string }{
		{"127.0.0.1:5000", "41.1.2.3", "", "41.1.2.3"},        // nginx on this machine
		{"127.0.0.1:5000", "41.1.2.3", "9.9.9.9", "41.1.2.3"}, // a forged True-Client-IP is ignored
		{"8.8.8.8:5000", "41.1.2.3", "", "8.8.8.8"},           // straight from the internet: header ignored
		{"127.0.0.1:5000", "not-an-ip", "", "127.0.0.1"},      // a broken header keeps the sender
		{"[::1]:5000", "2001:db8::1", "", "2001:db8::1"},      // IPv6 loopback
	}
	for _, c := range cases {
		var got string
		h := RealIP(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { got = r.RemoteAddr }))
		req := httptest.NewRequest("GET", "/", nil)
		req.RemoteAddr = c.remote
		req.Header.Set("X-Real-IP", c.realIP)
		if c.trueClient != "" {
			req.Header.Set("True-Client-IP", c.trueClient)
		}
		h.ServeHTTP(httptest.NewRecorder(), req)
		if got != c.want {
			t.Errorf("%+v: got %s", c, got)
		}
	}
}
