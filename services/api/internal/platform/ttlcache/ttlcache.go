// Package ttlcache keeps a value per key in this server's memory for a short time. Visitors who
// miss together share one load, so a busy store reads the database once per period, not once per
// request. Each server keeps its own copy, so nothing is shared and servers stay stateless.
package ttlcache

import (
	"sync"
	"time"

	"golang.org/x/sync/singleflight"
)

type Cache[V any] struct {
	ttl    time.Duration
	mu     sync.Mutex
	items  map[string]item[V]
	epoch  uint64
	flight singleflight.Group
	Now    func() time.Time
	// Life, when set, is how long one value is kept, at most the cache's ttl.
	Life func(V) time.Duration
}

type item[V any] struct {
	value V
	at    time.Time
}

func New[V any](ttl time.Duration) *Cache[V] {
	return &Cache[V]{ttl: ttl, items: map[string]item[V]{}, Now: time.Now}
}

func (c *Cache[V]) life(v V) time.Duration {
	if c.Life == nil {
		return c.ttl
	}
	return min(c.Life(v), c.ttl)
}

// Get returns the kept value, or loads it (once for everyone waiting) and keeps it. An error is
// never kept.
func (c *Cache[V]) Get(key string, load func() (V, error)) (V, error) {
	c.mu.Lock()
	it, ok := c.items[key]
	c.mu.Unlock()
	if ok && c.Now().Sub(it.at) < c.life(it.value) {
		return it.value, nil
	}
	c.mu.Lock()
	epoch := c.epoch
	c.mu.Unlock()
	v, err, _ := c.flight.Do(key, func() (any, error) {
		v, err := load()
		if err != nil {
			return v, err
		}
		c.mu.Lock()
		if c.epoch == epoch {
			if len(c.items) >= 10000 {
				for k, old := range c.items {
					if c.Now().Sub(old.at) >= c.ttl {
						delete(c.items, k)
					}
				}
			}
			if _, known := c.items[key]; known || len(c.items) < 10000 {
				c.items[key] = item[V]{value: v, at: c.Now()}
			}
		}
		c.mu.Unlock()
		return v, nil
	})
	if err != nil {
		var zero V
		return zero, err
	}
	return v.(V), nil
}

// Forget drops a key, so this server reads it again next time (after a change made here).
func (c *Cache[V]) Forget(key string) {
	c.mu.Lock()
	delete(c.items, key)
	c.epoch++ // a load already running must not put the forgotten value back
	c.mu.Unlock()
}
