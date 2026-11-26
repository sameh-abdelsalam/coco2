package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"regexp"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"koko/services/api/internal/mail"
)

func TestJWT(t *testing.T) {
	now := time.Unix(1_700_000_000, 0)
	secret := "0123456789abcdef0123456789abcdef"
	in := Claims{UserID: "u1", TenantID: "t1", Role: "owner", Name: "أحمد"}

	tok, err := SignJWT(secret, in, time.Hour, now)
	if err != nil {
		t.Fatalf("SignJWT: %v", err)
	}

	got, err := VerifyJWT(secret, tok, now.Add(30*time.Minute))
	if err != nil {
		t.Fatalf("VerifyJWT: %v", err)
	}
	if got.UserID != "u1" || got.TenantID != "t1" || got.Role != "owner" {
		t.Fatalf("unexpected claims: %+v", got)
	}

	if _, err := VerifyJWT(secret, tok, now.Add(2*time.Hour)); err == nil {
		t.Fatal("expected expired token error")
	}
	if _, err := VerifyJWT("wrong-secret-0123456789abcdef0123", tok, now); err == nil {
		t.Fatal("expected signature error")
	}
}

func TestValidatePIN(t *testing.T) {
	cases := []struct {
		pin  string
		want bool
	}{
		{"1234", true},
		{"123456", true},
		{"123", false},
		{"1234567", false},
		{"12ab", false},
		{"", false},
	}
	for _, tc := range cases {
		if got := ValidatePIN(tc.pin); got != tc.want {
			t.Errorf("ValidatePIN(%q) = %v, want %v", tc.pin, got, tc.want)
		}
	}
}

type memLockStore struct {
	counts map[string]int
}

func newMemLockStore() *memLockStore { return &memLockStore{counts: map[string]int{}} }

func (m *memLockStore) IsLocked(_ context.Context, key string) (bool, error) {
	return m.counts[key] >= PINMaxAttempts, nil
}

func (m *memLockStore) RecordFailure(_ context.Context, key string, maxAttempts int, _ time.Duration) (bool, int, error) {
	m.counts[key]++
	n := m.counts[key]
	if n >= maxAttempts {
		return true, 0, nil
	}
	return false, maxAttempts - n, nil
}

func (m *memLockStore) Reset(_ context.Context, key string) error {
	delete(m.counts, key)
	return nil
}

func TestPINGateLockout(t *testing.T) {
	ctx := context.Background()
	gate := NewPINGate(newMemLockStore())
	hash, err := HashSecret("2468")
	if err != nil {
		t.Fatal(err)
	}

	if err := gate.Verify(ctx, "t1", "u1", "", "2468"); err != ErrPINNotSet {
		t.Fatalf("expected ErrPINNotSet, got %v", err)
	}

	// 4 wrong attempts -> ErrPINWrong
	for i := 1; i <= 4; i++ {
		if err := gate.Verify(ctx, "t1", "u1", hash, "0000"); err != ErrPINWrong {
			t.Fatalf("attempt %d: expected ErrPINWrong, got %v", i, err)
		}
	}
	// Correct attempt resets counter
	if err := gate.Verify(ctx, "t1", "u1", hash, "2468"); err != nil {
		t.Fatalf("expected success after reset, got %v", err)
	}

	// 5 wrong attempts -> ErrPINLocked
	for i := 1; i <= 4; i++ {
		_ = gate.Verify(ctx, "t1", "u1", hash, "0000")
	}
	if err := gate.Verify(ctx, "t1", "u1", hash, "0000"); err != ErrPINLocked {
		t.Fatalf("5th attempt: expected ErrPINLocked, got %v", err)
	}
	// Even right PIN is blocked while locked
	if err := gate.Verify(ctx, "t1", "u1", hash, "2468"); err != ErrPINLocked {
		t.Fatalf("while locked: expected ErrPINLocked, got %v", err)
	}
}

type memAuthStore struct {
	users   map[string]User
	slugs   map[string]uuid.UUID
	pinHash map[uuid.UUID]string
}

func newMemAuthStore() *memAuthStore {
	return &memAuthStore{
		users:   map[string]User{},
		slugs:   map[string]uuid.UUID{},
		pinHash: map[uuid.UUID]string{},
	}
}

func (s *memAuthStore) RegisterTenantAndOwner(_ context.Context, _, storeSlug, ownerName, email, passwordHash string) (User, error) {
	if _, ok := s.slugs[storeSlug]; ok {
		return User{}, ErrSlugExists
	}
	if _, ok := s.users[email]; ok {
		return User{}, ErrEmailExists
	}
	tid := uuid.New()
	s.slugs[storeSlug] = tid
	u := User{ID: uuid.New(), TenantID: tid, Name: ownerName, Email: email, PasswordHash: passwordHash, Role: "owner", Active: true}
	s.users[email] = u
	return u, nil
}

func (s *memAuthStore) SlugTaken(_ context.Context, slug string) (bool, error) {
	_, ok := s.slugs[slug]
	return ok, nil
}

func (s *memAuthStore) FindUserByEmail(_ context.Context, email string) (User, error) {
	u, ok := s.users[email]
	if !ok {
		return User{}, ErrNotFound
	}
	return u, nil
}

func (s *memAuthStore) FindUserByID(_ context.Context, tenantID, userID uuid.UUID) (User, error) {
	for _, u := range s.users {
		if u.TenantID == tenantID && u.ID == userID {
			return u, nil
		}
	}
	return User{}, ErrNotFound
}

func (s *memAuthStore) CreateEmployee(_ context.Context, tenantID uuid.UUID, name, email, passwordHash string) (User, error) {
	if _, ok := s.users[email]; ok {
		return User{}, ErrEmailExists
	}
	u := User{ID: uuid.New(), TenantID: tenantID, Name: name, Email: email, PasswordHash: passwordHash, Role: "employee", Active: true}
	s.users[email] = u
	return u, nil
}

func (s *memAuthStore) ListEmployees(_ context.Context, tenantID uuid.UUID) ([]User, error) {
	var out []User
	for _, u := range s.users {
		if u.TenantID == tenantID {
			out = append(out, u)
		}
	}
	return out, nil
}

func (s *memAuthStore) GetOwnerPinHash(_ context.Context, tenantID uuid.UUID) (string, error) {
	return s.pinHash[tenantID], nil
}

func (s *memAuthStore) SetOwnerPinHash(_ context.Context, tenantID uuid.UUID, pinHash string) error {
	s.pinHash[tenantID] = pinHash
	return nil
}

func TestAuthHandlersAndRBAC(t *testing.T) {
	store := newMemAuthStore()
	gate := NewPINGate(newMemLockStore())
	secret := "0123456789abcdef0123456789abcdef"
	h := NewHandler(store, gate, nil, secret, time.Hour)
	outbox := &memSender{}
	h.EnableSignup(newMemSignupStore(), outbox, "https://example.test")

	r := chi.NewRouter()
	r.Post("/api/v1/auth/signup/start", h.SignupStart)
	r.Post("/api/v1/auth/signup/verify", h.SignupVerify)
	r.Post("/api/v1/auth/login", h.Login)
	r.Group(func(r chi.Router) {
		r.Use(RequireAuth(secret))
		r.Get("/api/v1/auth/me", h.Me)
		r.Post("/api/v1/admin/pin/verify", h.VerifyOwnerPIN)
		r.Group(func(r chi.Router) {
			r.Use(RequireRole("owner"))
			r.Post("/api/v1/admin/employees", h.CreateEmployee)
			r.Put("/api/v1/admin/pin", h.SetOwnerPIN)
		})
	})

	doReq := func(method, path, token string, body any) *httptest.ResponseRecorder {
		var buf bytes.Buffer
		if body != nil {
			_ = json.NewEncoder(&buf).Encode(body)
		}
		req := httptest.NewRequest(method, path, &buf)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// 1. Sign up: details, then the emailed code (a wrong code first)
	res := doReq("POST", "/api/v1/auth/signup/start", "", map[string]string{
		"storeName": "متجر النور",
		"storeSlug": "alnoor",
		"name":      "أحمد علي",
		"email":     "owner@alnoor.com",
		"password":  "secret1234",
	})
	if res.Code != http.StatusOK {
		t.Fatalf("signup start = %d, body = %s", res.Code, res.Body.String())
	}
	code := outbox.lastCode(t)
	if res := doReq("POST", "/api/v1/auth/signup/verify", "", map[string]string{"email": "owner@alnoor.com", "code": "000000x"}); res.Code != http.StatusUnprocessableEntity {
		t.Fatalf("wrong code = %d", res.Code)
	}
	res = doReq("POST", "/api/v1/auth/signup/verify", "", map[string]string{"email": "OWNER@alnoor.com", "code": code})
	if res.Code != http.StatusCreated {
		t.Fatalf("signup verify = %d, body = %s", res.Code, res.Body.String())
	}
	// The same email cannot start again.
	if res := doReq("POST", "/api/v1/auth/signup/start", "", map[string]string{"storeName": "x", "storeSlug": "other", "name": "x", "email": "owner@alnoor.com", "password": "secret1234"}); res.Code != http.StatusConflict {
		t.Fatalf("second signup = %d", res.Code)
	}
	var regResp struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal(res.Body.Bytes(), &regResp)
	ownerToken := regResp.Token

	// 2. Owner sets PIN and creates employee
	if res := doReq("PUT", "/api/v1/admin/pin", ownerToken, map[string]string{"pin": "4321"}); res.Code != http.StatusOK {
		t.Fatalf("set pin = %d", res.Code)
	}
	if res := doReq("POST", "/api/v1/admin/employees", ownerToken, map[string]string{
		"name": "سارة", "email": "emp@alnoor.com", "password": "secret1234",
	}); res.Code != http.StatusCreated {
		t.Fatalf("create employee = %d", res.Code)
	}

	// 3. Employee logs in
	loginRes := doReq("POST", "/api/v1/auth/login", "", map[string]string{"email": "emp@alnoor.com", "password": "secret1234"})
	if loginRes.Code != http.StatusOK {
		t.Fatalf("employee login = %d", loginRes.Code)
	}
	var empResp struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal(loginRes.Body.Bytes(), &empResp)
	empToken := empResp.Token

	// 4. Employee cannot create employees (403)
	if res := doReq("POST", "/api/v1/admin/employees", empToken, map[string]string{
		"name": "x", "email": "x@alnoor.com", "password": "secret1234",
	}); res.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for employee, got %d", res.Code)
	}

	// 5. Employee verifies owner PIN
	if res := doReq("POST", "/api/v1/admin/pin/verify", empToken, map[string]string{"pin": "4321"}); res.Code != http.StatusOK {
		t.Fatalf("pin verify = %d", res.Code)
	}
}

type memSignupStore struct{ m map[string]PendingSignup }

func newMemSignupStore() *memSignupStore { return &memSignupStore{m: map[string]PendingSignup{}} }

func (s *memSignupStore) Put(_ context.Context, email string, p PendingSignup, _ time.Duration) error {
	s.m[email] = p
	return nil
}

func (s *memSignupStore) Get(_ context.Context, email string) (PendingSignup, bool, error) {
	p, ok := s.m[email]
	return p, ok, nil
}

func (s *memSignupStore) Delete(_ context.Context, email string) error {
	delete(s.m, email)
	return nil
}

// memSender keeps sent emails so the test can read the code from them.
type memSender struct{ sent []mail.Message }

func (m *memSender) Send(_ context.Context, msg mail.Message) error {
	m.sent = append(m.sent, msg)
	return nil
}

func (m *memSender) lastCode(t *testing.T) string {
	t.Helper()
	if len(m.sent) == 0 {
		t.Fatal("no code email sent")
	}
	code := regexp.MustCompile(`\b\d{6}\b`).FindString(m.sent[len(m.sent)-1].Text)
	if code == "" {
		t.Fatal("no code in the email")
	}
	return code
}

func TestSignupWrongCodeLimit(t *testing.T) {
	h := NewHandler(newMemAuthStore(), NewPINGate(newMemLockStore()), nil, "0123456789abcdef0123456789abcdef", time.Hour)
	outbox := &memSender{}
	h.EnableSignup(newMemSignupStore(), outbox, "")
	post := func(fn http.HandlerFunc, body any) int {
		var buf bytes.Buffer
		_ = json.NewEncoder(&buf).Encode(body)
		rec := httptest.NewRecorder()
		fn(rec, httptest.NewRequest("POST", "/", &buf))
		return rec.Code
	}
	if c := post(h.SignupStart, map[string]string{"storeName": "س", "storeSlug": "shop", "name": "س", "email": "a@b.co", "password": "secret1234"}); c != http.StatusOK {
		t.Fatalf("start = %d", c)
	}
	code := outbox.lastCode(t)
	for i := 1; i < codeMaxAttempts; i++ {
		if c := post(h.SignupVerify, map[string]string{"email": "a@b.co", "code": "x"}); c != http.StatusUnprocessableEntity {
			t.Fatalf("attempt %d = %d", i, c)
		}
	}
	if c := post(h.SignupVerify, map[string]string{"email": "a@b.co", "code": "x"}); c != http.StatusGone {
		t.Fatalf("last wrong attempt = %d", c)
	}
	// After too many wrong codes even the right one is refused until a new code is asked for.
	if c := post(h.SignupVerify, map[string]string{"email": "a@b.co", "code": code}); c != http.StatusGone {
		t.Fatalf("right code after lock = %d", c)
	}
}
