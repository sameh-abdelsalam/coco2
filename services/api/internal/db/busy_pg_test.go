package db_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// A free connection passes; every connection taken answers 503 with Retry-After.
func TestBusyGuard(t *testing.T) {
	pool := testdb.Open(t)
	h := db.BusyGuard(pool)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) }))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusNoContent {
		t.Fatalf("free pool: %d", rec.Code)
	}
	ctx := context.Background()
	for i := int32(0); i < pool.Stat().MaxConns(); i++ {
		c, err := pool.Acquire(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer c.Release()
	}
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusServiceUnavailable || rec.Header().Get("Retry-After") != "5" {
		t.Fatalf("full pool: %d %q", rec.Code, rec.Header().Get("Retry-After"))
	}
}
