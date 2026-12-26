package storefront

import (
	"context"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"

	"coco/services/api/internal/events"
)

// browseTTL is how long a store's public catalog and settings are kept in memory for browsing
// (audit A26: every product list, product page, home page and feed used to read the store's whole
// catalog, settings and apps from the database). A merchant's change shows within this time.
// Cart pricing and checkout always read fresh data (catalogFresh, Config).
const browseTTL = 10 * time.Second

// With the store's change version (events.CatalogVersion, live cache 2026-12-14) a copy is kept while
// its products and settings did not change, up to keepMax; a burst of changes reads at most once per keepMin.
const (
	keepMin = 2 * time.Second
	// keepMax stays short: a few changes carry no event (a discount reaching its end time, stock going
	// down without running out).
	keepMax = time.Minute
)

// ttlCache keeps one value per key for browseTTL; concurrent misses for the same key share one
// load, so a busy store reads the database once per period, not once per visitor.
type ttlCache[V any] struct {
	mu     sync.Mutex
	items  map[string]ttlItem[V]
	flight singleflight.Group
	now    func() time.Time
	// version says how many changes the key's store had; nil or not ok: browseTTL alone.
	version func(key string) (string, bool)
}

type ttlItem[V any] struct {
	value   V
	at      time.Time
	version string
}

// fresh is whether a kept copy may answer: unchanged store (or a burst within keepMin), else browseTTL.
func (c *ttlCache[V]) fresh(it ttlItem[V], version string, known bool) bool {
	age := c.now().Sub(it.at)
	if !known {
		return age < browseTTL
	}
	return age < keepMin || (it.version == version && age < keepMax)
}

func newTTLCache[V any]() *ttlCache[V] {
	return &ttlCache[V]{items: map[string]ttlItem[V]{}, now: time.Now}
}

func (c *ttlCache[V]) get(key string, load func() (V, error)) (V, error) {
	version, known := "", false
	if c.version != nil {
		version, known = c.version(key)
	}
	c.mu.Lock()
	it, ok := c.items[key]
	c.mu.Unlock()
	if ok && c.fresh(it, version, known) {
		return it.value, nil
	}
	v, err, _ := c.flight.Do(key+"|"+version, func() (any, error) {
		v, err := load()
		if err != nil {
			return v, err
		}
		c.mu.Lock()
		// Drop expired entries now and then, so stores no longer visited do not stay in memory.
		if len(c.items) > 1000 {
			for k, old := range c.items {
				if c.now().Sub(old.at) >= keepMax {
					delete(c.items, k)
				}
			}
		}
		c.items[key] = ttlItem[V]{value: v, at: c.now(), version: version}
		c.mu.Unlock()
		return v, nil
	})
	if err != nil {
		var zero V
		return zero, err
	}
	return v.(V), nil
}

// newVersionedCache is a ttlCache keyed by store id that follows the store's change version.
func newVersionedCache[V any]() *ttlCache[V] {
	c := newTTLCache[V]()
	c.version = func(tid string) (string, bool) { return events.CatalogVersion(context.Background(), tid) }
	return c
}
