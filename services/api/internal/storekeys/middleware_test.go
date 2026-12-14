package storekeys

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
)

type fakeVerifier map[string]Caller

func (f fakeVerifier) Verify(_ context.Context, key string) (Caller, error) {
	if c, ok := f[key]; ok {
		return c, nil
	}
	return Caller{}, ErrInvalidKey
}

func TestRequireStore(t *testing.T) {
	tid := uuid.New()
	v := fakeVerifier{
		"pk": {TenantID: tid, Kind: Public, Origins: []string{"mystore.com", "localhost:3000"}},
		"sk": {TenantID: tid, Kind: Secret},
	}
	ok := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if TenantID(r) != tid {
			t.Error("tenant not on the request")
		}
		w.WriteHeader(http.StatusOK)
	})
	h := CORS(RequireStore(v, nil)(ok))

	cases := []struct {
		name, key, origin, method string
		want                      int
	}{
		{"no key", "", "", http.MethodGet, http.StatusUnauthorized},
		{"wrong key", "nope", "", http.MethodGet, http.StatusUnauthorized},
		{"public key from a server", "pk", "", http.MethodGet, http.StatusOK},
		{"public key from the store", "pk", "https://www.mystore.com", http.MethodGet, http.StatusOK},
		{"public key from a dev port", "pk", "http://localhost:3000", http.MethodGet, http.StatusOK},
		{"public key from another site", "pk", "https://evil.example", http.MethodGet, http.StatusForbidden},
		{"secret key from a server", "sk", "", http.MethodGet, http.StatusOK},
		{"secret key from a browser", "sk", "https://mystore.com", http.MethodGet, http.StatusForbidden},
		{"preflight carries no key", "", "https://mystore.com", http.MethodOptions, http.StatusNoContent},
	}
	for _, tc := range cases {
		req := httptest.NewRequest(tc.method, "/storefront/ping", nil)
		if tc.key != "" {
			req.Header.Set(HeaderKey, tc.key)
		}
		if tc.origin != "" {
			req.Header.Set("Origin", tc.origin)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != tc.want {
			t.Errorf("%s: got %d, want %d", tc.name, rec.Code, tc.want)
		}
		if tc.want == http.StatusOK && tc.origin != "" && rec.Header().Get("Access-Control-Allow-Origin") != tc.origin {
			t.Errorf("%s: missing CORS answer", tc.name)
		}
	}
}

func TestNormalizeHost(t *testing.T) {
	good := map[string]string{
		"https://www.MyStore.com/shop?x=1": "mystore.com",
		"shop.mystore.com.":                "shop.mystore.com",
		"localhost:3000":                   "localhost:3000",
	}
	for in, want := range good {
		if got, err := NormalizeHost(in); err != nil || got != want {
			t.Errorf("%q: got %q %v, want %q", in, got, err, want)
		}
	}
	for _, in := range []string{"", "my store.com", "-bad.com", "http://", "localhost:0", "localhost:99999"} {
		if _, err := NormalizeHost(in); err == nil {
			t.Errorf("%q accepted", in)
		}
	}
}

func TestAllowedOriginShapes(t *testing.T) {
	hosts := []string{"mystore.com", "localhost:3000"}
	for _, origin := range []string{"https://mystore.com", "https://www.mystore.com:443", "https://mystore.com.", "http://localhost:3000"} {
		if !Allowed(origin, hosts) {
			t.Errorf("%s refused", origin)
		}
	}
	for _, origin := range []string{"ftp://mystore.com", "https://user@mystore.com", "https://mystore.com/path", "https://mystore.com?x=1"} {
		if Allowed(origin, hosts) {
			t.Errorf("%s accepted", origin)
		}
	}
}
