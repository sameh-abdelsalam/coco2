package auth

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/platform/httpx"
)

type ctxKey string

const claimsCtxKey ctxKey = "auth_claims"

// ClaimsFromContext returns the authenticated JWT claims from the request context.
func ClaimsFromContext(ctx context.Context) (Claims, bool) {
	c, ok := ctx.Value(claimsCtxKey).(Claims)
	return c, ok
}

// ErrDeviceRevoked is what a DeviceVerifier returns for a key that is wrong, revoked or whose user
// is no longer active; the phone then has to sign in again.
var ErrDeviceRevoked = errors.New("device revoked")

// DeviceVerifier checks a CoCo Pay device key (paydevices.Store) and returns its user's claims.
type DeviceVerifier interface {
	VerifyDevice(ctx context.Context, key string) (Claims, error)
}

// deviceRoute says whether a phone key may call a route: only what CoCo Pay itself uses, so a lost
// phone never opens the store's orders, customers or settings.
func deviceRoute(method, path string) bool {
	switch method + " " + path {
	case "GET /api/v1/auth/me", "GET /api/v1/admin/integrations", "POST /api/v1/admin/transfers/incoming", "DELETE /api/v1/admin/pay-devices/me":
		return true
	}
	return strings.HasPrefix(path, "/api/v1/admin/pay-devices/me/")
}

// RequireAuth validates the Bearer JWT and attaches Claims to the request context.
func RequireAuth(secret string) func(http.Handler) http.Handler { return RequireAuthWith(secret, nil) }

// RequireAuthWith also accepts "Authorization: Device <key>" from a CoCo Pay phone when devices is set.
func RequireAuthWith(secret string, devices DeviceVerifier) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			hdr := r.Header.Get("Authorization")
			if devices != nil && strings.HasPrefix(hdr, "Device ") {
				if !deviceRoute(r.Method, strings.TrimSuffix(r.URL.Path, "/")) {
					httpx.Error(w, http.StatusForbidden, "forbidden", "هذا الإجراء متاح من لوحة التحكم فقط.", nil)
					return
				}
				claims, err := devices.VerifyDevice(r.Context(), strings.TrimSpace(strings.TrimPrefix(hdr, "Device ")))
				if errors.Is(err, ErrDeviceRevoked) {
					httpx.Error(w, http.StatusUnauthorized, "device_revoked", "تم إيقاف هذا الهاتف، يرجى تسجيل الدخول مجددًا.", nil)
					return
				}
				if err != nil {
					httpx.Internal(w) // a database error must not sign the phone out
					return
				}
				next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), claimsCtxKey, claims)))
				return
			}
			if hdr == "" {
				// The dashboard's session cookie (cookie.go); a write must carry ClientHeader.
				if ck, err := r.Cookie(SessionCookie); err == nil && ck.Value != "" {
					if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get(ClientHeader) == "" {
						httpx.Error(w, http.StatusForbidden, "forbidden", "طلب غير مسموح.", nil)
						return
					}
					hdr = "Bearer " + ck.Value
				}
			}
			if !strings.HasPrefix(hdr, "Bearer ") {
				httpx.Error(w, http.StatusUnauthorized, "unauthorized", "يرجى تسجيل الدخول أولًا.", nil)
				return
			}
			token := strings.TrimSpace(strings.TrimPrefix(hdr, "Bearer "))
			claims, err := VerifyJWT(secret, token, time.Now())
			if err != nil {
				httpx.Error(w, http.StatusUnauthorized, "unauthorized", "انتهت جلسة الدخول، يرجى تسجيل الدخول مجددًا.", nil)
				return
			}
			ctx := context.WithValue(r.Context(), claimsCtxKey, claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// RequireRole restricts access to users with the specified role (e.g. "owner").
func RequireRole(role string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			c, ok := ClaimsFromContext(r.Context())
			if !ok || c.Role != role {
				httpx.Error(w, http.StatusForbidden, "forbidden", "هذا الإجراء متاح لمالك المتجر فقط.", nil)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// TenantID returns the tenant of the signed-in user. Routes behind RequireAuth always have one.
func TenantID(r *http.Request) uuid.UUID {
	c, _ := ClaimsFromContext(r.Context())
	id, _ := uuid.Parse(c.TenantID)
	return id
}
