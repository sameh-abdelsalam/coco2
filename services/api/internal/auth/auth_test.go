package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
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
	users       map[string]User
	slugs       map[string]uuid.UUID
	lookupErr   error // when set, finding a user fails like a broken database
	registerErr error // when set, RegisterTenantAndOwner fails like a broken database
	banned      bool  // when set, Banned reports the sign-up as banned
}

func newMemAuthStore() *memAuthStore {
	return &memAuthStore{
		users: map[string]User{},
		slugs: map[string]uuid.UUID{},
	}
}

func (s *memAuthStore) RegisterTenantAndOwner(_ context.Context, _, storeSlug, ownerName, phone, email, passwordHash string) (User, error) {
	if s.registerErr != nil {
		return User{}, s.registerErr
	}
	if _, ok := s.slugs[storeSlug]; ok {
		return User{}, ErrSlugExists
	}
	if _, ok := s.users[phone]; ok {
		return User{}, ErrPhoneExists
	}
	tid := uuid.New()
	s.slugs[storeSlug] = tid
	u := User{ID: uuid.New(), TenantID: tid, Name: ownerName, Phone: phone, Email: email, PasswordHash: passwordHash, Role: "owner", Active: true}
	s.users[phone] = u
	return u, nil
}

func (s *memAuthStore) Banned(_ context.Context, _, _ string, _ []string) (bool, error) {
	return s.banned, nil
}

func (s *memAuthStore) SeeDevice(context.Context, uuid.UUID, string) error { return nil }

func (s *memAuthStore) EmailTaken(_ context.Context, email string) (bool, error) {
	for _, u := range s.users {
		if strings.EqualFold(u.Email, email) {
			return true, nil
		}
	}
	return false, nil
}

func (s *memAuthStore) SlugTaken(_ context.Context, slug string) (bool, error) {
	_, ok := s.slugs[slug]
	return ok, nil
}

func (s *memAuthStore) FindUserByPhone(_ context.Context, phone string) (User, error) {
	if s.lookupErr != nil {
		return User{}, s.lookupErr
	}
	u, ok := s.users[phone]
	if !ok {
		return User{}, ErrNotFound
	}
	return u, nil
}

func (s *memAuthStore) FindUserByID(_ context.Context, tenantID, userID uuid.UUID) (User, error) {
	if s.lookupErr != nil {
		return User{}, s.lookupErr
	}
	for _, u := range s.users {
		if u.TenantID == tenantID && u.ID == userID {
			return u, nil
		}
	}
	return User{}, ErrNotFound
}

func (s *memAuthStore) CreateEmployee(_ context.Context, tenantID uuid.UUID, name, phone, passwordHash string) (User, error) {
	if _, ok := s.users[phone]; ok {
		return User{}, ErrPhoneExists
	}
	u := User{ID: uuid.New(), TenantID: tenantID, Name: name, Phone: phone, PasswordHash: passwordHash, Role: "employee", Active: true}
	s.users[phone] = u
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
	h.EnableSignup(newMemSignupStore(), outbox, nil)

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

	// 1. Sign up: details, then the WhatsApp code (a wrong code first)
	res := doReq("POST", "/api/v1/auth/signup/start", "", map[string]string{
		"storeName": "متجر النور",
		"storeSlug": "alnoor",
		"name":      "أحمد علي",
		"phone":     "01012345678",
		"email":     "owner@alnoor.com",
		"password":  "secret1234",
	})
	if res.Code != http.StatusOK {
		t.Fatalf("signup start = %d, body = %s", res.Code, res.Body.String())
	}
	code := outbox.lastCode(t)
	if res := doReq("POST", "/api/v1/auth/signup/verify", "", map[string]string{"phone": "01012345678", "code": "000000x"}); res.Code != http.StatusUnprocessableEntity {
		t.Fatalf("wrong code = %d", res.Code)
	}
	res = doReq("POST", "/api/v1/auth/signup/verify", "", map[string]string{"phone": "010 1234 5678", "code": code})
	if res.Code != http.StatusCreated {
		t.Fatalf("signup verify = %d, body = %s", res.Code, res.Body.String())
	}
	// A taken email is refused before any code is sent.
	if res := doReq("POST", "/api/v1/auth/signup/start", "", map[string]string{"storeName": "x", "storeSlug": "other2", "name": "x", "phone": "01099999999", "email": "OWNER@alnoor.com", "password": "secret1234"}); res.Code != http.StatusConflict {
		t.Fatalf("taken email = %d", res.Code)
	}
	// The same number cannot start again.
	if res := doReq("POST", "/api/v1/auth/signup/start", "", map[string]string{"storeName": "x", "storeSlug": "other", "name": "x", "phone": "01012345678", "email": "x@alnoor.com", "password": "secret1234"}); res.Code != http.StatusConflict {
		t.Fatalf("second signup = %d", res.Code)
	}
	var regResp struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal(res.Body.Bytes(), &regResp)
	ownerToken := regResp.Token

	// 2. Owner creates a team member
	if res := doReq("POST", "/api/v1/admin/employees", ownerToken, map[string]string{
		"name": "سارة", "phone": "01111111111", "password": "secret1234",
	}); res.Code != http.StatusCreated {
		t.Fatalf("create employee = %d", res.Code)
	}

	// 3. Employee logs in
	loginRes := doReq("POST", "/api/v1/auth/login", "", map[string]string{"phone": "01111111111", "password": "secret1234"})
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
		"name": "x", "phone": "01222222222", "password": "secret1234",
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

// A missing number, a wrong password and a stopped account all answer the same 401 (a missing
// one costs the same bcrypt work, audit A15), and a stopped member is signed out on /auth/me too.
func TestLoginAnswersMissingAndStoppedTheSame(t *testing.T) {
	store := newMemAuthStore()
	secret := "0123456789abcdef0123456789abcdef"
	hash, err := HashSecret("secret1234")
	if err != nil {
		t.Fatal(err)
	}
	store.users["01111111111"] = User{ID: uuid.New(), TenantID: uuid.New(), Name: "سارة", Phone: "01111111111",
		PasswordHash: hash, Role: "employee", Active: true}
	stopped := User{ID: uuid.New(), TenantID: uuid.New(), Name: "موقوف", Phone: "01222222222",
		PasswordHash: hash, Role: "employee", Active: false}
	store.users["01222222222"] = stopped
	h := NewHandler(store, nil, secret, time.Hour)

	login := func(phone, password string) int {
		var buf bytes.Buffer
		_ = json.NewEncoder(&buf).Encode(map[string]string{"phone": phone, "password": password})
		rec := httptest.NewRecorder()
		h.Login(rec, httptest.NewRequest("POST", "/", &buf))
		return rec.Code
	}
	if c := login("01000000000", "secret1234"); c != http.StatusUnauthorized {
		t.Fatalf("unknown number = %d", c)
	}
	if c := login("01111111111", "wrong password"); c != http.StatusUnauthorized {
		t.Fatalf("wrong password = %d", c)
	}
	if c := login("01222222222", "secret1234"); c != http.StatusUnauthorized {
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
	h.EnableSignup(newMemSignupStore(), outbox, nil)
	post := func(fn http.HandlerFunc, body any) int {
		var buf bytes.Buffer
		_ = json.NewEncoder(&buf).Encode(body)
		rec := httptest.NewRecorder()
		fn(rec, httptest.NewRequest("POST", "/", &buf))
		return rec.Code
	}
	req := map[string]string{"storeName": "س", "storeSlug": "shop", "name": "س", "phone": "01012345678", "email": "a@b.co", "password": "secret1234"}
	store.lookupErr = errors.New("database down")
	if c := post(h.SignupStart, req); c != http.StatusInternalServerError {
		t.Fatalf("broken lookup = %d", c)
	}
	if c := post(h.PasswordStart, map[string]string{"phone": req["phone"]}); c != http.StatusInternalServerError {
		t.Fatalf("a reset during an outage must not say a code is coming: %d", c)
	}
	if len(outbox.sent) != 0 {
		t.Fatalf("a code was sent anyway: %d", len(outbox.sent))
	}
}

type memSignupStore struct {
	mu sync.Mutex
	m  map[string]PendingSignup
}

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
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.m, email)
	return nil
}

func (s *memSignupStore) ClaimCode(_ context.Context, key, codeHash string, max int) (PendingSignup, bool, bool, bool, int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.m[key]
	if !ok {
		return PendingSignup{}, false, false, false, 0, nil
	}
	if p.CodeHash == codeHash {
		if p.Claimed {
			return p, true, false, true, p.Attempts, nil
		}
		p.Claimed = true
		s.m[key] = p
		return p, true, true, true, p.Attempts, nil
	}
	p.Attempts++
	if p.Attempts >= max {
		delete(s.m, key)
	} else {
		s.m[key] = p
	}
	return PendingSignup{}, false, false, true, p.Attempts, nil
}

func (s *memSignupStore) ReleaseCode(_ context.Context, key, codeHash string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if p, ok := s.m[key]; ok && p.CodeHash == codeHash {
		p.Claimed = false
		s.m[key] = p
	}
	return nil
}

func (s *memSignupStore) DeleteCode(_ context.Context, key, codeHash string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if p, ok := s.m[key]; ok && p.CodeHash == codeHash {
		delete(s.m, key)
	}
	return nil
}

// memSender keeps the sent codes so the test can read them.
type memSender struct {
	mu   sync.Mutex
	sent []string
}

func (m *memSender) SendCode(_ context.Context, _, code string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.sent = append(m.sent, code)
	return nil
}

func (m *memSender) lastCode(t *testing.T) string {
	t.Helper()
	m.mu.Lock()
	defer m.mu.Unlock()
	for i := 0; len(m.sent) == 0 && i < 200; i++ { // a reset's code leaves after the answer
		m.mu.Unlock()
		time.Sleep(10 * time.Millisecond)
		m.mu.Lock()
	}
	if len(m.sent) == 0 {
		t.Fatal("no code sent")
	}
	return m.sent[len(m.sent)-1]
}

func TestSignupWrongCodeLimit(t *testing.T) {
	h := NewHandler(newMemAuthStore(), nil, "0123456789abcdef0123456789abcdef", time.Hour)
	outbox := &memSender{}
	h.EnableSignup(newMemSignupStore(), outbox, nil)
	post := func(fn http.HandlerFunc, body any) int {
		var buf bytes.Buffer
		_ = json.NewEncoder(&buf).Encode(body)
		rec := httptest.NewRecorder()
		fn(rec, httptest.NewRequest("POST", "/", &buf))
		return rec.Code
	}
	if c := post(h.SignupStart, map[string]string{"storeName": "س", "storeSlug": "shop", "name": "س", "phone": "01012345678", "email": "a@b.co", "password": "secret1234"}); c != http.StatusOK {
		t.Fatalf("start = %d", c)
	}
	code := outbox.lastCode(t)
	for i := 1; i < codeMaxAttempts; i++ {
		if c := post(h.SignupVerify, map[string]string{"phone": "01012345678", "code": "x"}); c != http.StatusUnprocessableEntity {
			t.Fatalf("attempt %d = %d", i, c)
		}
	}
	if c := post(h.SignupVerify, map[string]string{"phone": "01012345678", "code": "x"}); c != http.StatusGone {
		t.Fatalf("last wrong attempt = %d", c)
	}
	// After too many wrong codes even the right one is refused until a new code is asked for.
	if c := post(h.SignupVerify, map[string]string{"phone": "01012345678", "code": code}); c != http.StatusGone {
		t.Fatalf("right code after lock = %d", c)
	}
}

// A passing database failure while creating the store does not spend the code: the same code
// finishes the sign-up on the retry.
func TestSignupCodeSurvivesTransientFailure(t *testing.T) {
	store := newMemAuthStore()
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
	if c := post(h.SignupStart, map[string]string{"storeName": "س", "storeSlug": "shop", "name": "س", "phone": "01012345678", "email": "a@b.co", "password": "secret1234"}); c != http.StatusOK {
		t.Fatalf("start = %d", c)
	}
	code := outbox.lastCode(t)
	store.registerErr = errors.New("database down")
	if c := post(h.SignupVerify, map[string]string{"phone": "01012345678", "code": code}); c != http.StatusInternalServerError {
		t.Fatalf("verify during outage = %d", c)
	}
	store.registerErr = nil
	if c := post(h.SignupVerify, map[string]string{"phone": "01012345678", "code": code}); c != http.StatusCreated {
		t.Fatalf("same code after outage = %d", c)
	}
}

// Banned between sending the code and verifying it: the store is not created.
func TestSignupBanRecheckedAtVerify(t *testing.T) {
	store := newMemAuthStore()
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
	if c := post(h.SignupStart, map[string]string{"storeName": "س", "storeSlug": "shop", "name": "س", "phone": "01012345678", "email": "a@b.co", "password": "secret1234"}); c != http.StatusOK {
		t.Fatalf("start = %d", c)
	}
	store.banned = true
	if c := post(h.SignupVerify, map[string]string{"phone": "01012345678", "code": outbox.lastCode(t)}); c != http.StatusForbidden {
		t.Fatalf("verify while banned = %d", c)
	}
	if len(store.users) != 0 {
		t.Fatal("a store was created for a banned sign-up")
	}
}

// Parallel wrong guesses each count once: after codeMaxAttempts counted guesses the code is gone,
// however many arrived at the same moment.
func TestClaimCodeCountsParallelGuesses(t *testing.T) {
	s := newMemSignupStore()
	_ = s.Put(context.Background(), "01012345678", PendingSignup{CodeHash: "right"}, codeTTL)
	var wg sync.WaitGroup
	var mu sync.Mutex
	counted := 0
	for range 20 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, matched, _, found, _, err := s.ClaimCode(context.Background(), "01012345678", "wrong", codeMaxAttempts)
			if err == nil && found && !matched {
				mu.Lock()
				counted++
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	if counted != codeMaxAttempts {
		t.Fatalf("counted %d wrong guesses, want %d", counted, codeMaxAttempts)
	}
	if _, ok, _ := s.Get(context.Background(), "01012345678"); ok {
		t.Fatal("code still there after the limit")
	}
}

// A broken database at sign-in answers a server error, not "wrong password".
func TestLoginBrokenLookup(t *testing.T) {
	store := newMemAuthStore()
	store.lookupErr = errors.New("database down")
	h := NewHandler(store, nil, "0123456789abcdef0123456789abcdef", time.Hour)
	var buf bytes.Buffer
	_ = json.NewEncoder(&buf).Encode(map[string]string{"phone": "01012345678", "password": "secret1234"})
	rec := httptest.NewRecorder()
	h.Login(rec, httptest.NewRequest("POST", "/", &buf))
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("login during outage = %d", rec.Code)
	}
	// Someone already signed in keeps the session: a 401 would sign them out of every page.
	signedIn := context.WithValue(context.Background(), claimsCtxKey, Claims{UserID: uuid.NewString(), TenantID: uuid.NewString(), Role: "owner"})
	rec = httptest.NewRecorder()
	h.GetProfile(rec, httptest.NewRequest("GET", "/", nil).WithContext(signedIn))
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("profile during outage = %d", rec.Code)
	}
}

// The right code is claimed by one caller only, however many present it at once.
func TestClaimCodeOnlyOnce(t *testing.T) {
	s := newMemSignupStore()
	_ = s.Put(context.Background(), "01012345678", PendingSignup{CodeHash: "right"}, codeTTL)
	var wg sync.WaitGroup
	var mu sync.Mutex
	claimed := 0
	for range 20 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, matched, got, found, _, err := s.ClaimCode(context.Background(), "01012345678", "right", codeMaxAttempts)
			if err == nil && found && matched && got {
				mu.Lock()
				claimed++
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	if claimed != 1 {
		t.Fatalf("claimed %d times, want 1", claimed)
	}
}
