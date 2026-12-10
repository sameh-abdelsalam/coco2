package events

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
)

func TestAreaOf(t *testing.T) {
	id := uuid.NewString()
	cases := []struct{ path, area, id string }{
		{"/api/v1/admin/products/" + id + "/images", "products", id},
		{"/api/v1/admin/meta/connect", "meta", ""},
		{"/api/v1/admin/settings", "settings", ""},
		{"/api/v1/auth/me", "", ""},
	}
	for _, c := range cases {
		if a, i := areaOf(c.path); a != c.area || i != c.id {
			t.Errorf("areaOf(%q) = %q, %q", c.path, a, i)
		}
	}
}

// Only a successful write is announced; a read or a refused write is not.
func TestAnnounceWritesOnlySuccess(t *testing.T) {
	var sent []string
	old := publishFn
	publishFn = func(_ string, b []byte) { sent = append(sent, string(b)) }
	defer func() { publishFn = old }()
	tid := uuid.New()
	h := AnnounceWrites(func(*http.Request) uuid.UUID { return tid })(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("fail") != "" {
			http.Error(w, "no", http.StatusUnprocessableEntity)
			return
		}
		w.WriteHeader(http.StatusOK)
	}))
	for _, r := range []*http.Request{
		httptest.NewRequest("GET", "/api/v1/admin/products", nil),
		httptest.NewRequest("PUT", "/api/v1/admin/products?fail=1", nil),
		httptest.NewRequest("POST", "/api/v1/admin/meta/connect", nil),
	} {
		h.ServeHTTP(httptest.NewRecorder(), r)
	}
	if len(sent) != 1 || eventName(sent[0]) != "meta.changed" {
		t.Fatalf("sent %v, want one meta.changed", sent)
	}
}
