package db_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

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
	var last *pgxpool.Conn
	for i := int32(0); i < pool.Stat().MaxConns(); i++ {
		c, err := pool.Acquire(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if last != nil {
			defer last.Release()
		}
		last = c
	}
	// A connection that frees up lets the waiting request in.
	time.AfterFunc(100*time.Millisecond, last.Release)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusNoContent {
		t.Fatalf("freed pool: %d", rec.Code)
	}
	c, err := pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Release()
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusServiceUnavailable || rec.Header().Get("Retry-After") != "5" {
		t.Fatalf("full pool: %d %q", rec.Code, rec.Header().Get("Retry-After"))
	}
}

// The heavy routes hold a quarter of the connections at most; one more waits for its turn.
func TestHeavyGuard(t *testing.T) {
	pool := testdb.Open(t)
	in, leave := make(chan struct{}, 100), make(chan struct{})
	h := db.HeavyGuard(pool)(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { in <- struct{}{}; <-leave }))
	slots := max(2, int(pool.Config().MaxConns)/4)
	done := make(chan struct{})
	for range slots + 1 {
		go func() {
			h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/", nil))
			done <- struct{}{}
		}()
	}
	for range slots {
		<-in
	}
	select {
	case <-in:
		t.Fatal("more heavy requests than the slots")
	case <-time.After(100 * time.Millisecond):
	}
	leave <- struct{}{}
	<-in // the one that waited
	close(leave)
	for range slots + 1 {
		<-done
	}
}
