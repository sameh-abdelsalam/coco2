package platformadmin

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"coco/services/api/internal/auth"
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

// A write carrying only the panel cookie (a page on a store subdomain shares the site) is refused.
func TestWriteNeedsClientHeader(t *testing.T) {
	a := NewAuth(nil, nil, nil, nil, "0123456789abcdef0123456789abcdef", []string{"admin@example.com"}, "")
	h := a.require(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {}))
	req := httptest.NewRequest(http.MethodPost, "/platform/stores/x/block", nil)
	req.AddCookie(&http.Cookie{Name: cookieName, Value: "any"})
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("write without X-Coco-Client = %d, want 403", rec.Code)
	}
}

func TestLoginLimitKeyPerAddress(t *testing.T) {
	if loginLimitKey("a@x.co", "1.2.3.4") == loginLimitKey("a@x.co", "5.6.7.8") {
		t.Fatal("same limit key for two addresses")
	}
}

func TestListArgsCaps(t *testing.T) {
	req := httptest.NewRequest("GET", "/stores?page=999999999&q="+strings.Repeat("م", 150), nil)
	_, q, page := listArgs(req)
	if page != 100000 {
		t.Fatalf("page = %d", page)
	}
	if !utf8.ValidString(q) || len([]rune(q)) != 100 {
		t.Fatalf("q cut wrong: %d runes, valid=%v", len([]rune(q)), utf8.ValidString(q))
	}
}
