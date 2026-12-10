package fairshare

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestPerStoreCapsConcurrencyAndQueues(t *testing.T) {
	store := uuid.New()
	tid := func(r *http.Request) uuid.UUID { return store }
	p := NewPerStore(2, tid)

	var now, peak int32
	release := make(chan struct{})
	h := p.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c := atomic.AddInt32(&now, 1)
		for {
			old := atomic.LoadInt32(&peak)
			if c <= old || atomic.CompareAndSwapInt32(&peak, old, c) {
				break
			}
		}
		<-release
		atomic.AddInt32(&now, -1)
	}))

	done := make(chan struct{}, 5)
	for i := 0; i < 5; i++ {
		go func() {
			h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/", nil))
			done <- struct{}{}
		}()
	}
	// Give all five a chance to start; only two may be running at once.
	time.Sleep(50 * time.Millisecond)
	if p := atomic.LoadInt32(&peak); p != 2 {
		t.Fatalf("want 2 concurrent, got %d", p)
	}
	close(release)
	for i := 0; i < 5; i++ {
		<-done
	}
	if atomic.LoadInt32(&peak) != 2 {
		t.Fatalf("peak changed after release: %d", atomic.LoadInt32(&peak))
	}
}

// A caller that leaves while waiting for a slot is dropped, not run.
func TestPerStoreDropsWhenCallerGone(t *testing.T) {
	store := uuid.New()
	p := NewPerStore(1, func(r *http.Request) uuid.UUID { return store })

	hold := make(chan struct{})
	var ran int32
	h := p.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&ran, 1)
		if atomic.LoadInt32(&ran) == 1 {
			<-hold // the first request keeps the only slot busy
		}
	}))

	go h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/", nil))
	time.Sleep(20 * time.Millisecond)

	ctx, cancel := context.WithCancel(context.Background())
	waiting := make(chan struct{})
	go func() {
		h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/", nil).WithContext(ctx))
		close(waiting)
	}()
	time.Sleep(20 * time.Millisecond)
	cancel() // the second caller leaves before a slot frees
	select {
	case <-waiting:
	case <-time.After(time.Second):
		t.Fatal("waiter not released after caller left")
	}
	if atomic.LoadInt32(&ran) != 1 {
		t.Fatalf("second request should not have run, ran=%d", atomic.LoadInt32(&ran))
	}
	close(hold)
}
