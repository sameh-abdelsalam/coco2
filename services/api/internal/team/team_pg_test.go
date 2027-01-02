package team

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/platform/testdb"
)

// The owner setting a member's password ends the member's older sign-ins, like a reset does.
func TestOwnerSetPasswordEndsMemberSignIns(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	s := auth.NewPGStore(pool)
	suffix := uuid.NewString()[:8]
	owner, err := s.RegisterTenantAndOwner(ctx, "متجر "+suffix, "store-"+suffix, "المالك", "", "owner-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	var memberID uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO users (tenant_id, name, password_hash, role) VALUES ($1, 'عضو', 'hash', 'employee') RETURNING id`, owner.TenantID).Scan(&memberID); err != nil {
		t.Fatal(err)
	}
	before := time.Now().Add(-time.Minute).Unix()

	const secret = "test-secret"
	tok, err := auth.SignJWT(secret, auth.Claims{UserID: owner.ID.String(), TenantID: owner.TenantID.String(), Role: "owner"}, time.Hour, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	r := chi.NewRouter()
	r.Use(auth.RequireAuth(secret))
	NewHandler(pool).Routes(r)
	req := httptest.NewRequest(http.MethodPut, "/team/members/"+memberID.String()+"/password", strings.NewReader(`{"password":"new-password-1"}`))
	req.Header.Set("Authorization", "Bearer "+tok)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("set password: %d %s", rec.Code, rec.Body.String())
	}
	if old, err := s.SignedInBefore(ctx, owner.TenantID, memberID, before); err != nil || !old {
		t.Fatalf("the member's sign-in before the change must be stale, got %v err=%v", old, err)
	}
}

// A removed member stays removed: editing or resetting the password of the hidden row must not
// give it a phone and active sign-in again.
func TestRemovedMemberCannotBeRevived(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	owner, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "team-"+suffix, "المالك", "", "team-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	phone := fmt.Sprintf("012%08d", time.Now().UnixNano()%1e8)
	var memberID uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO users (tenant_id, name, phone, password_hash, role, removed_at, active)
		VALUES ($1, 'عضو محذوف', NULL, 'hash', 'employee', NOW(), false) RETURNING id`, owner.TenantID).Scan(&memberID); err != nil {
		t.Fatal(err)
	}
	const secret = "test-secret"
	tok, err := auth.SignJWT(secret, auth.Claims{UserID: owner.ID.String(), TenantID: owner.TenantID.String(), Role: "owner"}, time.Hour, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	r := chi.NewRouter()
	r.Use(auth.RequireAuth(secret))
	NewHandler(pool).Routes(r)
	call := func(method, path, body string) int {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+tok)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec.Code
	}
	if code := call(http.MethodPut, "/team/members/"+memberID.String(),
		`{"name":"رجع","phone":"`+phone+`","active":true,"permissions":["orders.view"]}`); code != http.StatusNotFound {
		t.Fatalf("update removed member: %d", code)
	}
	if code := call(http.MethodPut, "/team/members/"+memberID.String()+"/password",
		`{"password":"new-password-1"}`); code != http.StatusNotFound {
		t.Fatalf("password of removed member: %d", code)
	}
	// The owner's own password needs the current one or a code, never an open session alone.
	if code := call(http.MethodPut, "/team/members/"+owner.ID.String()+"/password",
		`{"password":"new-password-1"}`); code != http.StatusNotFound {
		t.Fatalf("the owner's password from the team page: %d", code)
	}
	var active bool
	var gotPhone *string
	if err := pool.QueryRow(ctx, `SELECT active, phone FROM users WHERE id = $1`, memberID).Scan(&active, &gotPhone); err != nil || active || gotPhone != nil {
		t.Fatalf("removed member revived: active=%v phone=%v %v", active, gotPhone, err)
	}
	// With no work in the period the removed member is not in the performance table either.
	req := httptest.NewRequest(http.MethodGet, "/team/performance", nil)
	req.Header.Set("Authorization", "Bearer "+tok)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), memberID.String()) || !strings.Contains(rec.Body.String(), owner.ID.String()) {
		t.Fatalf("performance: %d %s", rec.Code, rec.Body.String())
	}
}

// Creating a member switched off keeps the member off; the dashboard sends active on create too.
func TestCreateStoppedMember(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	owner, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "stop-"+suffix, "المالك", "", "stop-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	const secret = "test-secret"
	tok, err := auth.SignJWT(secret, auth.Claims{UserID: owner.ID.String(), TenantID: owner.TenantID.String(), Role: "owner"}, time.Hour, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	r := chi.NewRouter()
	r.Use(auth.RequireAuth(secret))
	NewHandler(pool).Routes(r)
	phone := fmt.Sprintf("015%08d", time.Now().UnixNano()%1e8)
	req := httptest.NewRequest(http.MethodPost, "/team/members",
		strings.NewReader(`{"name":"عضو","phone":"`+phone+`","password":"password-123","active":false,"permissions":[]}`))
	req.Header.Set("Authorization", "Bearer "+tok)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated || !strings.Contains(rec.Body.String(), `"active":false`) {
		t.Fatalf("create stopped member: %d %s", rec.Code, rec.Body.String())
	}
}

// Updating a member without a permissions field leaves the permissions as they were.
func TestUpdateWithoutPermissionsKeepsThem(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	owner, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "keep-"+suffix, "المالك", "", "keep-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	phone := fmt.Sprintf("010%08d", time.Now().UnixNano()%1e8)
	var memberID uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO users (tenant_id, name, phone, password_hash, role, permissions)
		VALUES ($1, 'عضو', $2, 'hash', 'employee', ARRAY['orders.view']) RETURNING id`, owner.TenantID, phone).Scan(&memberID); err != nil {
		t.Fatal(err)
	}
	const secret = "test-secret"
	tok, err := auth.SignJWT(secret, auth.Claims{UserID: owner.ID.String(), TenantID: owner.TenantID.String(), Role: "owner"}, time.Hour, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	r := chi.NewRouter()
	r.Use(auth.RequireAuth(secret))
	NewHandler(pool).Routes(r)
	req := httptest.NewRequest(http.MethodPut, "/team/members/"+memberID.String(),
		strings.NewReader(`{"name":"عضو جديد","phone":"`+phone+`","active":true}`))
	req.Header.Set("Authorization", "Bearer "+tok)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("update: %d %s", rec.Code, rec.Body.String())
	}
	var perms []string
	if err := pool.QueryRow(ctx, `SELECT permissions FROM users WHERE id = $1`, memberID).Scan(&perms); err != nil || len(perms) != 1 || perms[0] != "orders.view" {
		t.Fatalf("permissions wiped: %v %v", perms, err)
	}
}
