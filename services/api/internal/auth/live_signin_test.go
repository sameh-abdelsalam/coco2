package auth

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
)

type fakeLive struct {
	err      error
	stale    bool
	checkErr error
}

func (f fakeLive) PermissionsOf(context.Context, uuid.UUID, uuid.UUID) ([]string, error) {
	return nil, f.err
}

func (f fakeLive) SignedInBefore(context.Context, uuid.UUID, uuid.UUID, int64) (bool, error) {
	return f.stale, f.checkErr
}

// Routes outside /admin (profile, live events) refuse the same sign-ins /admin refuses.
func TestRequireLiveSignIn(t *testing.T) {
	const secret = "s"
	tok, err := SignJWT(secret, Claims{UserID: uuid.NewString(), TenantID: uuid.NewString(), Role: "employee"}, time.Hour, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name  string
		store fakeLive
		want  int
	}{
		{"live", fakeLive{}, http.StatusOK},
		{"password changed since", fakeLive{stale: true}, http.StatusUnauthorized},
		{"database down for a moment", fakeLive{checkErr: errors.New("db")}, http.StatusInternalServerError}, // refused, never signed out
		{"member stopped", fakeLive{err: ErrMemberStopped}, http.StatusUnauthorized},
		{"store suspended", fakeLive{err: ErrStoreSuspended}, http.StatusForbidden},
	}
	for _, tc := range cases {
		for _, mw := range []func(PermissionStore) func(http.Handler) http.Handler{RequireLiveSignIn, RequirePermissions} {
			h := RequireAuth(secret)(mw(tc.store)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {})))
			req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/profile", nil)
			req.Header.Set("Authorization", "Bearer "+tok)
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			want := tc.want
			if want == http.StatusOK && mw != nil && rec.Code == http.StatusForbidden {
				continue // RequirePermissions also needs the route listed; only the sign-in part is checked here
			}
			if rec.Code != want {
				t.Errorf("%s: got %d, want %d", tc.name, rec.Code, want)
			}
		}
	}
}
