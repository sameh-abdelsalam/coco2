package httpx

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5/middleware"
)

// The request logger must keep streaming working: the live stream checks for http.Flusher.
func TestLoggerKeepsFlusher(t *testing.T) {
	var flushable bool
	h := RequestLogger(slog.Default())(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, flushable = w.(http.Flusher)
	}))
	h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/api/v1/events", nil))
	if !flushable {
		t.Fatal("the logged response writer lost http.Flusher")
	}
}

// The log line carries the request id chi's RequestID middleware put on the context (audit A7).
func TestLoggerLogsRequestID(t *testing.T) {
	var buf strings.Builder
	log := slog.New(slog.NewJSONHandler(&buf, nil))
	h := middleware.RequestID(RequestLogger(log)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {})))
	h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/api/v1/orders", nil))
	if !strings.Contains(buf.String(), `"request_id"`) {
		t.Fatalf("no request id in %s", buf.String())
	}
}

func TestDecodeJSONRefusesOversizedTrailingBody(t *testing.T) {
	var v struct {
		Name string `json:"name"`
	}
	body := `{"name":"x"}` + strings.Repeat(" ", 100)
	if err := DecodeJSON(httptest.NewRequest("POST", "/", strings.NewReader(body)), &v, 16); err == nil {
		t.Fatal("oversized body accepted")
	}
}
