package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
)

// countLimiter is an in-memory limiter with Count and Clear, like the Redis one.
type countLimiter struct{ n map[string]int }

func (l *countLimiter) Allow(_ context.Context, key string, limit int, _ time.Duration) (bool, int, time.Duration, error) {
	l.n[key]++
	return l.n[key] <= limit, 0, 0, nil
}
func (l *countLimiter) Count(_ context.Context, key string) (int, error) { return l.n[key], nil }
func (l *countLimiter) Clear(_ context.Context, key string) error        { delete(l.n, key); return nil }

func TestLoginLocksOnlyTheGuesser(t *testing.T) {
	store := newMemAuthStore()
	hash, _ := HashSecret("secret1234")
	store.users["01012345678"] = User{ID: uuid.New(), TenantID: uuid.New(), Phone: "01012345678", PasswordHash: hash, Role: "owner", Active: true}
	h := NewHandler(store, &countLimiter{n: map[string]int{}}, "0123456789abcdef0123456789abcdef", time.Hour)
	login := func(addr, password string) int {
		var buf bytes.Buffer
		_ = json.NewEncoder(&buf).Encode(map[string]string{"phone": "01012345678", "password": password})
		req := httptest.NewRequest("POST", "/", &buf)
		req.RemoteAddr = addr
		rec := httptest.NewRecorder()
		h.Login(rec, req)
		return rec.Code
	}
	for i := 0; i < loginWrongLimit; i++ {
		login("6.6.6.6", "wrong password")
	}
	if c := login("6.6.6.6", "secret1234"); c != http.StatusTooManyRequests {
		t.Fatalf("guesser with the right password = %d, want locked", c)
	}
	if c := login("1.2.3.4", "secret1234"); c != http.StatusOK {
		t.Fatalf("owner from another address = %d, want 200", c)
	}
	for i := 0; i < loginWrongLimit-1; i++ {
		login("1.2.3.4", "wrong password")
	}
	if c := login("1.2.3.4", "secret1234"); c != http.StatusOK {
		t.Fatalf("right password under the limit = %d", c)
	}
	// 9 before the clear + 5 now would pass the limit had the right password not cleared it
	// (and stays under the 20 a minute per address).
	for i := 0; i < 5; i++ {
		login("1.2.3.4", "wrong password")
	}
	if c := login("1.2.3.4", "secret1234"); c != http.StatusOK {
		t.Fatalf("a right password must clear the count, got %d", c)
	}
}
