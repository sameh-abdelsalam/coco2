package team

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/platform/testdb"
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
