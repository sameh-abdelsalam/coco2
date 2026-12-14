package storefront

import (
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestTTLCacheLoadsOncePerPeriod(t *testing.T) {
	c := newTTLCache[int]()
	now := time.Unix(1000, 0)
	c.now = func() time.Time { return now }
	var loads atomic.Int32
	load := func() (int, error) { loads.Add(1); time.Sleep(5 * time.Millisecond); return 7, nil }
	var wg sync.WaitGroup
	for range 50 {
		wg.Add(1)
		go func() { defer wg.Done(); _, _ = c.get("t1", load) }()
	}
	wg.Wait()
	if n := loads.Load(); n != 1 {
		t.Fatalf("50 visitors at once loaded %d times, want 1", n)
	}
	now = now.Add(browseTTL)
	if v, _ := c.get("t1", load); v != 7 || loads.Load() != 2 {
		t.Fatalf("after the period: value %d, loads %d", v, loads.Load())
	}
}

func TestVersionedCacheKeepsWhileUnchanged(t *testing.T) {
	c := newTTLCache[int]()
	now := time.Unix(1000, 0)
	c.now = func() time.Time { return now }
	version, known := "1", true
	c.version = func(string) (string, bool) { return version, known }
	var loads atomic.Int32
	load := func() (int, error) { return int(loads.Add(1)), nil }
	_, _ = c.get("t1", load)
	now = now.Add(30 * time.Second) // unchanged store: no read past browseTTL
	if _, _ = c.get("t1", load); loads.Load() != 1 {
		t.Fatalf("unchanged store read again: %d", loads.Load())
	}
	version = "2"
	if v, _ := c.get("t1", load); v != 2 {
		t.Fatalf("a change was not read: %d", v)
	}
	version = "3" // a burst: within keepMin the copy answers
	if _, _ = c.get("t1", load); loads.Load() != 2 {
		t.Fatalf("burst read again: %d", loads.Load())
	}
	known = false // Redis cannot say: browseTTL
	now = now.Add(browseTTL)
	if _, _ = c.get("t1", load); loads.Load() != 3 {
		t.Fatalf("no version and old copy: %d", loads.Load())
	}
}
