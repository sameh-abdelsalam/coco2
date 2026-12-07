package httpx

import (
	"net"
	"net/http"
	"strings"
)

// RealIP puts the visitor's address in r.RemoteAddr (bare, no port). The API listens on 127.0.0.1
// behind nginx, which overwrites X-Real-IP with the address it saw, so that header is trusted only
// on a request from the machine itself. Every other forwarding header (X-Forwarded-For,
// True-Client-IP) is ignored: a visitor can write them, and a forged address would escape every
// per-address limit (chi's RealIP trusted them; staticcheck SA1019).
func RealIP(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil {
			host = r.RemoteAddr
		}
		if ip := net.ParseIP(host); ip != nil && ip.IsLoopback() {
			if real := net.ParseIP(strings.TrimSpace(r.Header.Get("X-Real-IP"))); real != nil {
				host = real.String()
			}
		}
		r.RemoteAddr = host
		next.ServeHTTP(w, r)
	})
}
