package storekeys

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/ratelimit"
	"coco/services/api/internal/platform/ttlcache"
)

// HeaderKey is the header every store request carries.
const HeaderKey = "X-Store-Key"

// Requests per minute one visitor address may send to a store, and a ceiling for the whole store
// against a runaway script (audit A37: 1,200 a minute for all visitors together refused a busy
// campaign at about 4 visitors a second). One page view makes several requests, and many mobile
// customers in Egypt share one address, so both are generous.
const (
	perVisitorMinute = 600
	perStoreMinute   = 300000 // 5,000 a second (owner 2026-12-10: up to 1,000 orders a second, each several requests)
	// badKeysPerMinute wrong keys from one address stop it for the rest of the minute.
	badKeysPerMinute = 30
)

// Cached keeps each verified key for ttl in this server's memory, so a store request does not
// check its key in the database every time (audit A36). A stopped key or a changed address list
// takes effect within ttl.
func Cached(v Verifier, ttl time.Duration) Verifier {
	return &cachedVerifier{v: v, cache: ttlcache.New[Caller](ttl)}
}

type cachedVerifier struct {
	v     Verifier
	cache *ttlcache.Cache[Caller]
}

func (c *cachedVerifier) Verify(ctx context.Context, key string) (Caller, error) {
	// The cache is keyed by the key's hash, so secret keys themselves are not kept in memory.
	sum := sha256.Sum256([]byte(key))
	return c.cache.Get(hex.EncodeToString(sum[:]), func() (Caller, error) {
		return c.v.Verify(context.WithoutCancel(ctx), key)
	})
}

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
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil ||
		(u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" {
		return false
	}
	h := strings.TrimSuffix(strings.ToLower(u.Host), ".")
	h = strings.TrimPrefix(h, "www.")
	if (u.Scheme == "https" && strings.HasSuffix(h, ":443")) || (u.Scheme == "http" && strings.HasSuffix(h, ":80")) {
		h = h[:strings.LastIndex(h, ":")]
	}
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
			// A browser's EventSource cannot send a header: the live routes take the public key in the
			// address (it is public; a secret key is never read from there).
			if q := r.URL.Query().Get("key"); key == "" && strings.HasSuffix(r.URL.Path, "/live") && !strings.HasPrefix(q, "sk_") {
				key = q
			}
			if key == "" {
				httpx.Error(w, http.StatusUnauthorized, "store_key_missing", "أرسل مفتاح المتجر في الترويسة "+HeaderKey+".", nil)
				return
			}
			// An address that sent many wrong keys is stopped before the database is asked again.
			badKey := "store-key-bad:" + r.RemoteAddr
			if cnt, ok := limiter.(interface {
				Count(context.Context, string) (int, error)
			}); ok {
				if n, err := cnt.Count(r.Context(), badKey); err == nil && n >= badKeysPerMinute {
					httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "طلبات كثيرة بمفتاح غير صحيح، حاول بعد دقيقة.", nil)
					return
				}
			}
			c, err := v.Verify(r.Context(), key)
			if errors.Is(err, ErrInvalidKey) {
				if limiter != nil {
					_, _, _, _ = limiter.Allow(r.Context(), badKey, badKeysPerMinute, time.Minute)
				}
				httpx.Error(w, http.StatusUnauthorized, "store_key_invalid", "مفتاح المتجر غير صحيح أو تم إيقافه.", nil)
				return
			}
			if errors.Is(err, ErrStorePaused) || errors.Is(err, ErrStoreNotFound) {
				httpx.Error(w, http.StatusForbidden, "store_paused", PausedMsg, nil)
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
				if ok, _, retry, err := limiter.Allow(r.Context(), "store-visitor:"+c.TenantID.String()+":"+r.RemoteAddr, perVisitorMinute, time.Minute); err == nil && !ok {
					w.Header().Set("Retry-After", retryAfter(retry))
					httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "طلبات كثيرة، حاول بعد قليل.", nil)
					return
				}
				if ok, _, retry, err := limiter.Allow(r.Context(), "store:"+c.TenantID.String(), perStoreMinute, time.Minute); err == nil && !ok {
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
