package events

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestSSEHub(t *testing.T) {
	hub := NewHub()
	ctx, cancel := context.WithCancel(context.Background())
	req := httptest.NewRequest("GET", "/api/v1/events", nil).WithContext(ctx)
	rec := httptest.NewRecorder()

	done := make(chan struct{})
	go func() {
		hub.ServeSSE("t1", rec, req)
		close(done)
	}()

	time.Sleep(20 * time.Millisecond)
	hub.Publish("t1", "notification", map[string]string{"title": "تم التأكيد تلقائيًا عبر واتساب"})
	time.Sleep(20 * time.Millisecond)
	cancel()
	<-done

	if !strings.Contains(rec.Body.String(), "تم التأكيد تلقائيًا عبر واتساب") {
		t.Fatalf("expected SSE event in body, got %s", rec.Body.String())
	}
}
