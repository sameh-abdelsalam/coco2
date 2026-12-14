package ttlcache

import (
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestCache(t *testing.T) {
	c := New[int](time.Minute)
	now := time.Unix(1000, 0)
	c.Now = func() time.Time { return now }
	var loads atomic.Int32
	load := func() (int, error) { loads.Add(1); time.Sleep(5 * time.Millisecond); return 7, nil }
	var wg sync.WaitGroup
	for range 50 {
		wg.Add(1)
		go func() { defer wg.Done(); _, _ = c.Get("k", load) }()
	}
	wg.Wait()
	if loads.Load() != 1 {
		t.Fatalf("50 at once loaded %d times", loads.Load())
	}
	now = now.Add(time.Minute)
	if _, _ = c.Get("k", load); loads.Load() != 2 {
		t.Fatal("not loaded again after the period")
	}
	c.Forget("k")
	if _, _ = c.Get("k", load); loads.Load() != 3 {
		t.Fatal("not loaded again after Forget")
	}
	if _, err := c.Get("e", func() (int, error) { return 0, errors.New("x") }); err == nil {
		t.Fatal("error not returned")
	}
	if v, _ := c.Get("e", func() (int, error) { return 5, nil }); v != 5 {
		t.Fatal("an error was kept")
	}
}

func TestCacheForgetDuringLoadDoesNotRepopulate(t *testing.T) {
	c := New[int](time.Minute)
	started := make(chan struct{})
	release := make(chan struct{})
	done := make(chan struct{})
	go func() {
		_, _ = c.Get("k", func() (int, error) { close(started); <-release; return 1, nil })
		close(done)
	}()
	<-started
	c.Forget("k")
	close(release)
	<-done
	loads := 0
	_, _ = c.Get("k", func() (int, error) { loads++; return 2, nil })
	if loads != 1 {
		t.Fatal("forgotten value was put back by the running load")
	}
}
