package storekeys

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

type countLimiter struct{ n map[string]int }

func (l *countLimiter) Allow(_ context.Context, key string, limit int, _ time.Duration) (bool, int, time.Duration, error) {
	l.n[key]++
	return l.n[key] <= limit, 0, 0, nil
}
func (l *countLimiter) Count(_ context.Context, key string) (int, error) { return l.n[key], nil }

type noKeys struct{ asked int }

func (v *noKeys) Verify(context.Context, string) (Caller, error) {
	v.asked++
	return Caller{}, ErrInvalidKey
}

func TestWrongKeysStopTheAddress(t *testing.T) {
	v := &noKeys{}
	h := RequireStore(v, &countLimiter{n: map[string]int{}})(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	call := func() int {
		req := httptest.NewRequest("GET", "/", nil)
		req.RemoteAddr = "6.6.6.6"
		req.Header.Set(HeaderKey, "pk_live_wrong")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code
	}
	for i := 0; i < badKeysPerMinute; i++ {
		if c := call(); c != http.StatusUnauthorized {
			t.Fatalf("try %d = %d", i, c)
		}
	}
	if c := call(); c != http.StatusTooManyRequests || v.asked != badKeysPerMinute {
		t.Fatalf("after the limit = %d, database asked %d times", c, v.asked)
	}
}

type oneKey struct{}

func (oneKey) Verify(_ context.Context, key string) (Caller, error) {
	if key != "pk_live_1" && key != "sk_live_1" {
		return Caller{}, ErrInvalidKey
	}
	return Caller{}, nil
}

// EventSource sends no header: only the live routes read the key from the address, and only a public one.
func TestKeyInTheAddress(t *testing.T) {
	h := RequireStore(oneKey{}, nil)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) }))
	for target, want := range map[string]int{
		"/storefront/live?key=pk_live_1":             http.StatusOK,
		"/storefront/orders/OR-1/live?key=pk_live_1": http.StatusOK,
		"/storefront/live?key=sk_live_1":             http.StatusUnauthorized,
		"/storefront/live":                           http.StatusUnauthorized,
		"/storefront/orders/OR-1?key=pk_live_1":      http.StatusUnauthorized,
	} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest("GET", target, nil))
		if rec.Code != want {
			t.Errorf("%s = %d, want %d", target, rec.Code, want)
		}
	}
}
