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
