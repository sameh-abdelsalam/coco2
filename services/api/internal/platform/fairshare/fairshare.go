// Package fairshare bounds how many heavy requests one store runs at the same time, so a burst from
// one store cannot hold the shared database connections and slow other stores (plan C6). Requests
// wait for a free slot instead of being refused (owner 2026-12-10: a merchant must never be blocked
// or even notice, and customers never at all): a merchant's back-to-back work, however much, only
// ever has one request in flight, so it never waits; only truly simultaneous floods (a script or a
// bug) are serialized. It is in memory per API server, so a Redis outage cannot affect it, and each
// server protects its own connection pool.
package fairshare

import (
	"context"
	"net/http"
	"sync"

	"github.com/google/uuid"
)

// PerStore gives each store at most n concurrent slots on the routes it wraps.
type PerStore struct {
	n   int
	tid func(*http.Request) uuid.UUID
	mu  sync.Mutex
	sem map[uuid.UUID]chan struct{}
}

// NewPerStore allows n concurrent heavy requests per store; tid reads the store from the request.
func NewPerStore(n int, tid func(*http.Request) uuid.UUID) *PerStore {
	return &PerStore{n: n, tid: tid, sem: map[uuid.UUID]chan struct{}{}}
}

func (p *PerStore) slot(id uuid.UUID) chan struct{} {
	p.mu.Lock()
	defer p.mu.Unlock()
	ch := p.sem[id]
	if ch == nil {
		ch = make(chan struct{}, p.n)
		p.sem[id] = ch
	}
	return ch
}

// Take waits for one of the store's places; release gives it back. It fails only when ctx ends.
func (p *PerStore) Take(ctx context.Context, id uuid.UUID) (release func(), err error) {
	if id == uuid.Nil || p.n <= 0 {
		return func() {}, nil
	}
	ch := p.slot(id)
	select {
	case ch <- struct{}{}:
		return func() { <-ch }, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// Middleware runs next only while fewer than n requests of the same store are already in flight;
// any beyond that wait for a slot to free, or stop if the caller goes away before one does.
func (p *PerStore) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var id uuid.UUID
		if p.tid != nil {
			id = p.tid(r)
		}
		release, err := p.Take(r.Context(), id)
		if err != nil {
			return // The caller left before a slot freed; there is no one to answer and nothing to run.
		}
		defer release()
		next.ServeHTTP(w, r)
	})
}

// shortcut: a store's slot channel is never removed from the map, so it grows to the number of
// stores that have ever used a heavy route (a tiny channel each). Fine at the target scale; add
// eviction of idle entries if this ever holds millions of stores on one server.
