package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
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

type memAuthStore struct {
	users     map[string]User
	slugs     map[string]uuid.UUID
	lookupErr error // when set, FindUserByEmail fails like a broken database
}

func newMemAuthStore() *memAuthStore {
	return &memAuthStore{
		users: map[string]User{},
		slugs: map[string]uuid.UUID{},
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
	if s.lookupErr != nil {
		return User{}, s.lookupErr
	}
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

func TestAuthHandlersAndRBAC(t *testing.T) {
	store := newMemAuthStore()
	secret := "0123456789abcdef0123456789abcdef"
	h := NewHandler(store, nil, secret, time.Hour)
	outbox := &memSender{}
	h.EnableSignup(newMemSignupStore(), outbox, "https://example.test")

	r := chi.NewRouter()
	r.Post("/api/v1/auth/signup/start", h.SignupStart)
	r.Post("/api/v1/auth/signup/verify", h.SignupVerify)
	r.Post("/api/v1/auth/login", h.Login)
	r.Group(func(r chi.Router) {
		r.Use(RequireAuth(secret))
		r.Get("/api/v1/auth/me", h.Me)
		r.Post("/api/v1/auth/refresh", h.Refresh)
		r.Group(func(r chi.Router) {
			r.Use(RequireRole("owner"))
			r.Post("/api/v1/admin/employees", h.CreateEmployee)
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

	// 2. Owner creates a team member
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

	// 5. A signed-in user gets a fresh token that works; no token, no refresh.
	ref := doReq("POST", "/api/v1/auth/refresh", empToken, nil)
	var refResp struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal(ref.Body.Bytes(), &refResp)
	if ref.Code != http.StatusOK || refResp.Token == "" {
		t.Fatalf("refresh = %d, body = %s", ref.Code, ref.Body.String())
	}
	if res := doReq("GET", "/api/v1/auth/me", refResp.Token, nil); res.Code != http.StatusOK {
		t.Fatalf("me with refreshed token = %d", res.Code)
	}
	if res := doReq("POST", "/api/v1/auth/refresh", "", nil); res.Code != http.StatusUnauthorized {
		t.Fatalf("refresh without token = %d", res.Code)
	}
}

// A missing address, a wrong password and a stopped account all answer the same 401 (a missing
// one costs the same bcrypt work, audit A15), and a stopped member is signed out on /auth/me too.
func TestLoginAnswersMissingAndStoppedTheSame(t *testing.T) {
	store := newMemAuthStore()
	secret := "0123456789abcdef0123456789abcdef"
	hash, err := HashSecret("secret1234")
	if err != nil {
		t.Fatal(err)
	}
	store.users["emp@b.co"] = User{ID: uuid.New(), TenantID: uuid.New(), Name: "سارة", Email: "emp@b.co",
		PasswordHash: hash, Role: "employee", Active: true}
	stopped := User{ID: uuid.New(), TenantID: uuid.New(), Name: "موقوف", Email: "stopped@b.co",
		PasswordHash: hash, Role: "employee", Active: false}
	store.users["stopped@b.co"] = stopped
	h := NewHandler(store, nil, secret, time.Hour)

	login := func(email, password string) int {
		var buf bytes.Buffer
		_ = json.NewEncoder(&buf).Encode(map[string]string{"email": email, "password": password})
		rec := httptest.NewRecorder()
		h.Login(rec, httptest.NewRequest("POST", "/", &buf))
		return rec.Code
	}
	if c := login("nobody@b.co", "secret1234"); c != http.StatusUnauthorized {
		t.Fatalf("unknown email = %d", c)
	}
	if c := login("emp@b.co", "wrong password"); c != http.StatusUnauthorized {
		t.Fatalf("wrong password = %d", c)
	}
	if c := login("stopped@b.co", "secret1234"); c != http.StatusUnauthorized {
		t.Fatalf("stopped account = %d", c)
	}

	tok, err := SignJWT(secret, Claims{UserID: stopped.ID.String(), TenantID: stopped.TenantID.String(),
		Role: stopped.Role, Name: stopped.Name}, time.Hour, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest("GET", "/me", nil)
	req.Header.Set("Authorization", "Bearer "+tok)
	rec := httptest.NewRecorder()
	h.Me(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("stopped member's me = %d, body = %s", rec.Code, rec.Body.String())
	}
}

// A broken user lookup must not send a sign-up code the signup cannot finish.
func TestSignupStartRefusesBrokenLookup(t *testing.T) {
	store := newMemAuthStore()
	h := NewHandler(store, nil, "0123456789abcdef0123456789abcdef", time.Hour)
	outbox := &memSender{}
	h.EnableSignup(newMemSignupStore(), outbox, "")
	post := func(fn http.HandlerFunc, body any) int {
		var buf bytes.Buffer
		_ = json.NewEncoder(&buf).Encode(body)
		rec := httptest.NewRecorder()
		fn(rec, httptest.NewRequest("POST", "/", &buf))
		return rec.Code
	}
	req := map[string]string{"storeName": "س", "storeSlug": "shop", "name": "س", "email": "a@b.co", "password": "secret1234"}
	store.lookupErr = errors.New("database down")
	if c := post(h.SignupStart, req); c != http.StatusInternalServerError {
		t.Fatalf("broken lookup = %d", c)
	}
	if len(outbox.sent) != 0 {
		t.Fatalf("a code was emailed anyway: %d", len(outbox.sent))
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
	h := NewHandler(newMemAuthStore(), nil, "0123456789abcdef0123456789abcdef", time.Hour)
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
