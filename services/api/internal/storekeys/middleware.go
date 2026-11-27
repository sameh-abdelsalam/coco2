package storekeys

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"koko/services/api/internal/platform/httpx"
	"koko/services/api/internal/platform/ratelimit"
)

// HeaderKey is the header every store request carries.
const HeaderKey = "X-Store-Key"

// Requests per minute one store may send (all its visitors together). Generous on purpose: it stops
// a runaway script, not a busy store.
const perMinute = 1200

type ctxKey struct{}

// Verifier recognizes a store from its key (Store.Verify).
type Verifier interface {
	Verify(ctx context.Context, key string) (Caller, error)
}

// FromContext returns the store recognized by RequireStore.
func FromContext(ctx context.Context) (Caller, bool) {
	c, ok := ctx.Value(ctxKey{}).(Caller)
	return c, ok
}

// TenantID returns the store of a request behind RequireStore.
func TenantID(r *http.Request) uuid.UUID {
	c, _ := FromContext(r.Context())
	return c.TenantID
}

// Allowed reports whether a browser Origin (https://www.mystore.com) is one of the store's
// addresses. Both the bare and the www form of an address are allowed.
func Allowed(origin string, hosts []string) bool {
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" {
		return false
	}
	h := strings.TrimPrefix(strings.ToLower(u.Host), "www.")
	for _, allowed := range hosts {
		if h == allowed {
			return true
		}
	}
	return false
}

// CORS answers browser preflight requests for the storefront routes. A preflight does not carry
// the key, so it is answered for any origin; the real request is then refused by RequireStore
// when its origin is not one of the store's addresses.
func CORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if origin := r.Header.Get("Origin"); origin != "" {
			w.Header().Add("Vary", "Origin")
			if r.Method == http.MethodOptions {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Content-Type, "+HeaderKey+", Idempotency-Key")
				w.Header().Set("Access-Control-Max-Age", "600")
				w.WriteHeader(http.StatusNoContent)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

// RequireStore recognizes the store from X-Store-Key and puts it on the request. From a browser
// (an Origin header) only the public key works, and only from the store's allowed addresses.
func RequireStore(v Verifier, limiter ratelimit.Limiter) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			key := strings.TrimSpace(r.Header.Get(HeaderKey))
			if key == "" {
				httpx.Error(w, http.StatusUnauthorized, "store_key_missing", "أرسل مفتاح المتجر في الترويسة "+HeaderKey+".", nil)
				return
			}
			c, err := v.Verify(r.Context(), key)
			if errors.Is(err, ErrInvalidKey) {
				httpx.Error(w, http.StatusUnauthorized, "store_key_invalid", "مفتاح المتجر غير صحيح أو تم إيقافه.", nil)
				return
			}
			if err != nil {
				httpx.Internal(w)
				return
			}
			if origin := r.Header.Get("Origin"); origin != "" {
				if c.Kind == Secret {
					httpx.Error(w, http.StatusForbidden, "secret_key_in_browser", "المفتاح السري يُستخدم من خادم المتجر فقط، لا من المتصفح. استخدم المفتاح العام.", nil)
					return
				}
				if !Allowed(origin, c.Origins) {
					httpx.Error(w, http.StatusForbidden, "origin_not_allowed", "هذا العنوان غير مضاف ضمن عناوين المتجر المسموح بها في لوحة التحكم.", nil)
					return
				}
				w.Header().Set("Access-Control-Allow-Origin", origin)
			}
			if limiter != nil {
				// A limiter error lets the request through: Redis trouble must not close the stores.
				if ok, _, retry, err := limiter.Allow(r.Context(), "store:"+c.TenantID.String(), perMinute, time.Minute); err == nil && !ok {
					w.Header().Set("Retry-After", retryAfter(retry))
					httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "طلبات كثيرة من هذا المتجر، حاول بعد قليل.", nil)
					return
				}
			}
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), ctxKey{}, c)))
		})
	}
}

func retryAfter(d time.Duration) string {
	s := int(d.Seconds())
	if s < 1 {
		s = 1
	}
	return strconv.Itoa(s)
}
