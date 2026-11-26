package httpx

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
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
