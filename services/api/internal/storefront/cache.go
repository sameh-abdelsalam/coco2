package storefront

import (
	"sync"
	"time"

	"golang.org/x/sync/singleflight"
)

// browseTTL is how long a store's public catalog and settings are kept in memory for browsing
// (audit A26: every product list, product page, home page and feed used to read the store's whole
// catalog, settings and apps from the database). A merchant's change shows within this time.
// Cart pricing and checkout always read fresh data (catalogFresh, Config).
const browseTTL = 10 * time.Second

// ttlCache keeps one value per key for browseTTL; concurrent misses for the same key share one
// load, so a busy store reads the database once per period, not once per visitor.
type ttlCache[V any] struct {
	mu     sync.Mutex
	items  map[string]ttlItem[V]
	flight singleflight.Group
	now    func() time.Time
}

type ttlItem[V any] struct {
	value V
	at    time.Time
}

func newTTLCache[V any]() *ttlCache[V] {
	return &ttlCache[V]{items: map[string]ttlItem[V]{}, now: time.Now}
}

func (c *ttlCache[V]) get(key string, load func() (V, error)) (V, error) {
	c.mu.Lock()
	it, ok := c.items[key]
	c.mu.Unlock()
	if ok && c.now().Sub(it.at) < browseTTL {
		return it.value, nil
	}
	v, err, _ := c.flight.Do(key, func() (any, error) {
		v, err := load()
		if err != nil {
			return v, err
		}
		c.mu.Lock()
		// Drop expired entries now and then, so stores no longer visited do not stay in memory.
		if len(c.items) > 1000 {
			for k, old := range c.items {
				if c.now().Sub(old.at) >= browseTTL {
					delete(c.items, k)
				}
			}
		}
		c.items[key] = ttlItem[V]{value: v, at: c.now()}
		c.mu.Unlock()
		return v, nil
	})
	if err != nil {
		var zero V
		return zero, err
	}
	return v.(V), nil
}
