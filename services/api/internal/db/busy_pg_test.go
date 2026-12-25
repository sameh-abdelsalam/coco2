package db_test

import (
	"context"
	"errors"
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

// The heavy reads hold a quarter of the connections at most; one more waits for its turn.
func TestSlots(t *testing.T) {
	pool := testdb.Open(t)
	slots, ctx := db.NewSlots(pool), context.Background()
	var release func()
	for range max(2, int(pool.Config().MaxConns)/4) {
		var err error
		if release, err = slots.Take(ctx); err != nil {
			t.Fatal(err)
		}
	}
	short, cancel := context.WithTimeout(ctx, 50*time.Millisecond)
	defer cancel()
	if _, err := slots.Take(short); !errors.Is(err, db.ErrBusy) {
		t.Fatalf("no place left: %v", err)
	}
	time.AfterFunc(50*time.Millisecond, release)
	if _, err := slots.Take(ctx); err != nil {
		t.Fatalf("a freed place: %v", err)
	}
}
