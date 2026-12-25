package db

import (
	"context"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/platform/httpx"
)

// busyWait is how long a request waits for a free database connection before it is told to come
// back (C7): never a request hanging until the proxy cuts it.
const busyWait = 10 * time.Second

// BusyGuard answers 503 with Retry-After when every database connection stayed taken for busyWait;
// the dashboard waits that long and tries again by itself. A free connection passes at once. The
// pool serves its waiters in turn, so a waiting request never loses its place to a newer one (load
// test 2026-12-25: looking every 50 ms left it to chance, and some waited the whole 10 s).
func BusyGuard(pool *pgxpool.Pool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if full(pool) {
				ctx, cancel := context.WithTimeout(r.Context(), busyWait)
				c, err := pool.Acquire(ctx)
				cancel()
				if err != nil {
					busy(w, r)
					return
				}
				c.Release()
			}
			next.ServeHTTP(w, r)
		})
	}
}

// HeavyGuard lets the routes under it hold at most a quarter of the connections, so a few big
// reports never keep orders and checkouts waiting; the reports wait for each other instead.
func HeavyGuard(pool *pgxpool.Pool) func(http.Handler) http.Handler {
	slots := make(chan struct{}, max(2, int(pool.Config().MaxConns)/4))
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ctx, cancel := context.WithTimeout(r.Context(), busyWait)
			defer cancel()
			select {
			case slots <- struct{}{}:
				defer func() { <-slots }()
				next.ServeHTTP(w, r)
			case <-ctx.Done():
				busy(w, r)
			}
		})
	}
}

func busy(w http.ResponseWriter, r *http.Request) {
	if r.Context().Err() != nil {
		return // the visitor left
	}
	w.Header().Set("Retry-After", "5")
	httpx.Error(w, http.StatusServiceUnavailable, "busy", "الخدمة مزدحمة الآن، تُعاد المحاولة خلال ثوانٍ.", nil)
}

func full(pool *pgxpool.Pool) bool {
	s := pool.Stat()
	return s.AcquiredConns() >= s.MaxConns()
}
