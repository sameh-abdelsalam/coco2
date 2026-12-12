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

func TestParseAmount(t *testing.T) {
	for in, want := range map[string]float64{"10000.00": 10000, "10,000.00": 10000, " 5.5 ": 5.5, "0": 0} {
		if got, err := parseAmount(in); err != nil || got != want {
			t.Errorf("%q: %v %v", in, got, err)
		}
	}
	for _, in := range []string{"", "-100", "+100", "1e9", "NaN", "Inf", "99999999", "abc", "1.2.3"} {
		if _, err := parseAmount(in); err == nil {
			t.Errorf("%q accepted", in)
		}
	}
}
