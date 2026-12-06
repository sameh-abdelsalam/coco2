package platformadmin

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"koko/services/api/internal/auth"
)

// A merchant token, even one carrying an admin email and role, never opens the panel: panel tokens
// use their own key.
func TestMerchantTokenRefused(t *testing.T) {
	const secret = "0123456789abcdef0123456789abcdef"
	a := NewAuth(nil, nil, nil, nil, secret, []string{"admin@example.com"}, "")
	merchant, err := auth.SignJWT(secret, auth.Claims{UserID: "admin@example.com", TenantID: "platform", Role: role}, time.Hour, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	reached := false
	h := a.require(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { reached = true }))
	for _, c := range []*http.Cookie{nil, {Name: cookieName, Value: merchant}, {Name: auth.SessionCookie, Value: merchant}} {
		r := httptest.NewRequest(http.MethodGet, "/api/v1/platform/me", nil)
		if c != nil {
			r.AddCookie(c)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if reached || w.Code != http.StatusUnauthorized {
			t.Fatalf("cookie %v: code %d reached %v", c, w.Code, reached)
		}
	}
}
