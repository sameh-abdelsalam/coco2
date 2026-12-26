package db

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/platform/httpx"
)

// busyWait is how long a request waits for a free database connection before it is told to come
// back (C7): never a request hanging until the proxy cuts it.
const busyWait = 10 * time.Second

// BusyGuard answers 503 with Retry-After when every database connection stayed taken for busyWait;
// the dashboard waits that long and tries again by itself. A free connection passes at once.
// Waiting requests stand in one line outside the pool: first come first in (load test 2026-12-25:
// each looking for itself left it to chance, and some waited the whole 10 s), and never ahead of a
// request already let in that needs its next connection.
func BusyGuard(pool *pgxpool.Pool) func(http.Handler) http.Handler {
	line := make(chan struct{}, 1) // held by the first in line; Go serves a channel's waiters in turn
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if (full(pool) || len(line) > 0) && !waitTurn(r.Context(), pool, line) {
				Busy(w, r)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func waitTurn(ctx context.Context, pool *pgxpool.Pool, line chan struct{}) bool {
	ctx, cancel := context.WithTimeout(ctx, busyWait)
	defer cancel()
	select {
	case line <- struct{}{}:
		defer func() { <-line }()
	case <-ctx.Done():
		return false
	}
	for full(pool) {
		select {
		case <-ctx.Done():
			return false
		case <-time.After(2 * time.Millisecond):
		}
	}
	return true
}

// Slots are the places of the heavy reads: they hold at most a quarter of the connections, so a few
// big reports never keep orders and checkouts waiting; the reports wait for each other instead.
type Slots chan struct{}

func NewSlots(pool *pgxpool.Pool) Slots {
	return make(Slots, max(3, int(pool.Config().MaxConns)/4)) // 3: more than one store's share (main.go)
}

// ErrBusy is a heavy read that found no place for busyWait; answer it with Busy.
var ErrBusy = errors.New("db: no place for a heavy read")

// Take waits for a place; release gives it back.
func (s Slots) Take(ctx context.Context) (release func(), err error) {
	ctx, cancel := context.WithTimeout(ctx, busyWait)
	defer cancel()
	select {
	case s <- struct{}{}:
		return func() { <-s }, nil
	case <-ctx.Done():
		return nil, ErrBusy
	}
}

// Busy answers that the request should come back in a few seconds. The pages do it by themselves for
// three minutes with their loading mark on: no buyer or merchant is told the platform is busy (owner,
// 2026-12-26).
func Busy(w http.ResponseWriter, r *http.Request) {
	if r.Context().Err() != nil {
		return // the visitor left
	}
	w.Header().Set("Retry-After", "5")
	httpx.Error(w, http.StatusServiceUnavailable, "busy", "تعذّر إكمال العملية الآن. حاول مرة أخرى.", nil)
}

func full(pool *pgxpool.Pool) bool {
	s := pool.Stat()
	return s.AcquiredConns() >= s.MaxConns()
}
