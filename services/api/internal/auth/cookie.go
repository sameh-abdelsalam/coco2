package auth

import (
	"net/http"
	"time"
)

// SessionCookie keeps the dashboard's session where page scripts cannot read it (HttpOnly), so a
// script that runs on the page can never take the token (audit A84: it was kept in localStorage).
// The dashboard keeps the token itself only in memory and gets it again from this cookie on start.
const SessionCookie = "koko_session"

// ClientHeader must come with every write signed by the cookie: another site cannot send a custom
// header without the API allowing it, so a forged form or link never acts as the merchant.
const ClientHeader = "X-Coco-Client"

func setSession(w http.ResponseWriter, r *http.Request, token string, ttl time.Duration) {
	http.SetCookie(w, &http.Cookie{Name: SessionCookie, Value: token, Path: "/api/", MaxAge: int(ttl.Seconds()),
		HttpOnly: true, Secure: secureRequest(r), SameSite: http.SameSiteStrictMode})
}

func clearSession(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{Name: SessionCookie, Value: "", Path: "/api/", MaxAge: -1,
		HttpOnly: true, Secure: secureRequest(r), SameSite: http.SameSiteStrictMode})
}

func secureRequest(r *http.Request) bool {
	return r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"
}
