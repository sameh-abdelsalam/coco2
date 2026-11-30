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
