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

type memResetStore struct {
	*memAuthStore
	setTo string
}

func (s *memResetStore) SetPassword(_ context.Context, _, _ uuid.UUID, hash string) error {
	s.setTo = hash
	return nil
}

func TestPasswordReset(t *testing.T) {
	store := &memResetStore{memAuthStore: newMemAuthStore()}
	store.users["01012345678"] = User{ID: uuid.New(), TenantID: uuid.New(), Phone: "01012345678", Active: true}
	h := NewHandler(store, nil, "0123456789abcdef0123456789abcdef", time.Hour)
	outbox := &memSender{}
	h.EnableSignup(newMemSignupStore(), outbox, nil)
	post := func(fn http.HandlerFunc, body any) int {
		var buf bytes.Buffer
		_ = json.NewEncoder(&buf).Encode(body)
		rec := httptest.NewRecorder()
		fn(rec, httptest.NewRequest("POST", "/", &buf))
		return rec.Code
	}
	// A number with no account gets the same answer and no code.
	if c := post(h.PasswordStart, map[string]string{"phone": "01000000000"}); c != http.StatusOK || len(outbox.sent) != 0 {
		t.Fatalf("unknown number = %d, sent %d", c, len(outbox.sent))
	}
	if c := post(h.PasswordStart, map[string]string{"phone": "01012345678"}); c != http.StatusOK {
		t.Fatalf("start = %d", c)
	}
	code := outbox.lastCode(t)
	if c := post(h.PasswordReset, map[string]string{"phone": "01012345678", "code": "000000x", "password": "newsecret1"}); c != http.StatusUnprocessableEntity {
		t.Fatalf("wrong code = %d", c)
	}
	if c := post(h.PasswordReset, map[string]string{"phone": "01012345678", "code": code, "password": "short"}); c != http.StatusUnprocessableEntity {
		t.Fatalf("short password = %d", c)
	}
	if c := post(h.PasswordReset, map[string]string{"phone": "01012345678", "code": code, "password": "newsecret1"}); c != http.StatusOK || store.setTo == "" {
		t.Fatalf("reset = %d, saved %q", c, store.setTo)
	}
	// The code works once.
	if c := post(h.PasswordReset, map[string]string{"phone": "01012345678", "code": code, "password": "newsecret2"}); c != http.StatusGone {
		t.Fatalf("second use = %d", c)
	}
}
