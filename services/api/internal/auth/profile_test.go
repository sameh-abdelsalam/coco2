package auth

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

type memProfileStore struct {
	*memAuthStore
	created time.Time
}

func (s memProfileStore) ProfileExtras(context.Context, uuid.UUID, uuid.UUID) (string, string, time.Time, error) {
	return "متجر النور", "https://x.test/store/alnoor", s.created, nil
}

func TestGetProfile(t *testing.T) {
	secret := "0123456789abcdef0123456789abcdef"
	mem := newMemAuthStore()
	u := User{ID: uuid.New(), TenantID: uuid.New(), Name: "أحمد", Email: "a@x.com", Role: "employee", Active: true, Number: "EM-101"}
	mem.users[u.Email] = u
	created := time.Date(2026, 11, 1, 10, 0, 0, 0, time.UTC)
	h := NewHandler(memProfileStore{mem, created}, nil, secret, time.Hour)
	r := chi.NewRouter()
	r.With(RequireAuth(secret)).Get("/auth/profile", h.GetProfile)

	get := func(c Claims) *httptest.ResponseRecorder {
		tok, err := SignJWT(secret, c, time.Hour, time.Now())
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest("GET", "/auth/profile", nil)
		req.Header.Set("Authorization", "Bearer "+tok)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	res := get(Claims{UserID: u.ID.String(), TenantID: u.TenantID.String(), Role: u.Role})
	if res.Code != http.StatusOK {
		t.Fatalf("profile = %d, %s", res.Code, res.Body.String())
	}
	var p Profile
	if err := json.Unmarshal(res.Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	if p.Name != u.Name || p.Email != u.Email || p.Role != "employee" || p.Number != "EM-101" || p.StoreName != "متجر النور" || !p.CreatedAt.Equal(created) {
		t.Fatalf("profile = %+v", p)
	}
	if strings.Contains(res.Body.String(), "assword") {
		t.Fatal("profile leaks the password hash")
	}

	// A stopped member gets nothing.
	u.Active = false
	mem.users[u.Email] = u
	if res := get(Claims{UserID: u.ID.String(), TenantID: u.TenantID.String(), Role: u.Role}); res.Code != http.StatusUnauthorized {
		t.Fatalf("stopped member = %d", res.Code)
	}
}

func (s memProfileStore) SetPassword(_ context.Context, _, userID uuid.UUID, hash string) error {
	for k, u := range s.users {
		if u.ID == userID {
			u.PasswordHash = hash
			s.users[k] = u
		}
	}
	return nil
}

func (s memProfileStore) SetEmail(_ context.Context, _, userID uuid.UUID, email string) error {
	if o, ok := s.users[email]; ok && o.ID != userID {
		return ErrEmailExists
	}
	for k, u := range s.users {
		if u.ID == userID {
			delete(s.users, k)
			u.Email = email
			s.users[email] = u
		}
	}
	return nil
}

func TestChangePasswordAndEmail(t *testing.T) {
	secret := "0123456789abcdef0123456789abcdef"
	mem := newMemAuthStore()
	u := User{ID: uuid.New(), TenantID: uuid.New(), Name: "أحمد", Email: "a@x.com", PasswordHash: mustHashSecret("old-pass-1"), Role: "owner", Active: true}
	mem.users[u.Email] = u
	mem.users["b@x.com"] = User{ID: uuid.New(), TenantID: uuid.New(), Email: "b@x.com", Active: true}
	h := NewHandler(memProfileStore{memAuthStore: mem}, nil, secret, time.Hour)
	r := chi.NewRouter()
	r.With(RequireAuth(secret)).Post("/auth/password/change", h.ChangePassword)
	r.With(RequireAuth(secret)).Post("/auth/email/change", h.ChangeEmail)
	r.With(RequireAuth(secret)).Post("/auth/email/confirm", h.ConfirmEmail)
	box := &memMail{}
	h.EnableSignup(newMemSignupStore(), &memSender{}, nil) // the codes of sign-up go on WhatsApp; this one never does
	h.EnableEmailChange(box)
	tok, _ := SignJWT(secret, Claims{UserID: u.ID.String(), TenantID: u.TenantID.String(), Role: u.Role}, time.Hour, time.Now())
	post := func(path, body string) (int, map[string]any) {
		req := httptest.NewRequest("POST", path, strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+tok)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		var out map[string]any
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		return rec.Code, out
	}
	field := func(out map[string]any, k string) bool {
		f, _ := out["fields"].(map[string]any)
		_, ok := f[k]
		return ok
	}

	if c, out := post("/auth/password/change", `{"currentPassword":"wrong","newPassword":"new-pass-1"}`); c != 422 || !field(out, "currentPassword") {
		t.Fatalf("wrong current = %d %v", c, out)
	}
	if c, out := post("/auth/password/change", `{"currentPassword":"old-pass-1","newPassword":"short"}`); c != 422 || !field(out, "newPassword") {
		t.Fatalf("short = %d %v", c, out)
	}
	if c, _ := post("/auth/password/change", `{"currentPassword":"old-pass-1","newPassword":"new-pass-1"}`); c != 200 {
		t.Fatalf("change = %d", c)
	}
	if !VerifySecret(mem.users["a@x.com"].PasswordHash, "new-pass-1") {
		t.Fatal("password not saved")
	}

	if c, out := post("/auth/email/change", `{"currentPassword":"new-pass-1","email":"bad"}`); c != 422 || !field(out, "email") {
		t.Fatalf("bad email = %d %v", c, out)
	}
	if c, out := post("/auth/email/change", `{"currentPassword":"new-pass-1","email":"B@x.com"}`); c != 409 || !field(out, "email") {
		t.Fatalf("taken email = %d %v", c, out)
	}
	if c, out := post("/auth/email/change", `{"currentPassword":"old-pass-1","email":"c@x.com"}`); c != 422 || !field(out, "currentPassword") {
		t.Fatalf("old password = %d %v", c, out)
	}
	if c, _ := post("/auth/email/change", `{"currentPassword":"new-pass-1","email":" C@x.com "}`); c != 200 || len(box.sent) != 1 || box.sent[0].To != "c@x.com" {
		t.Fatalf("email change = %d, sent %+v", c, box.sent)
	}
	if _, ok := mem.users["c@x.com"]; ok {
		t.Fatal("the email was saved before its code")
	}
	code := regexp.MustCompile(`\b\d{6}\b`).FindString(box.sent[0].Text)
	wrong := "000000"
	if code == wrong {
		wrong = "111111"
	}
	if c, out := post("/auth/email/confirm", `{"code":"`+wrong+`"}`); c != 422 || !field(out, "code") {
		t.Fatalf("wrong code = %d %v", c, out)
	}
	if c, out := post("/auth/email/confirm", `{"code":"`+code+`"}`); c != 200 || out["email"] != "c@x.com" {
		t.Fatalf("confirm = %d %v", c, out)
	}
	if c, _ := post("/auth/email/confirm", `{"code":"`+code+`"}`); c != 410 {
		t.Fatalf("the same code again = %d", c)
	}
	if _, ok := mem.users["c@x.com"]; !ok {
		t.Fatal("email not saved")
	}
}
