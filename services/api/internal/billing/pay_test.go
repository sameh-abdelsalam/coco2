package billing

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Only the offered ways pass; a bad phone or an unknown way is refused before anything is stored.
func TestPayRefusesBadInput(t *testing.T) {
	h := NewHandler(nil, EasyKash{}, "", slog.New(slog.NewTextHandler(io.Discard, nil)))
	for _, body := range []string{`{"mobile":"123","method":"card"}`, `{"mobile":"01012345678","method":"valu"}`, `{"mobile":"01012345678"}`} {
		rec := httptest.NewRecorder()
		h.pay(rec, httptest.NewRequest(http.MethodPost, "/subscription/pay", strings.NewReader(body)))
		if rec.Code != http.StatusUnprocessableEntity {
			t.Fatalf("%s: %d", body, rec.Code)
		}
	}
	// A valid request with no EasyKash keys answers "not available".
	rec := httptest.NewRecorder()
	h.pay(rec, httptest.NewRequest(http.MethodPost, "/subscription/pay", strings.NewReader(`{"mobile":"01012345678","method":"fawry","plan":"9m"}`)))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("not ready: %d", rec.Code)
	}
}
