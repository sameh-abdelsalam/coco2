package db

import (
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
func BusyGuard(pool *pgxpool.Pool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			for end := time.Now().Add(busyWait); full(pool); {
				if time.Now().After(end) {
					w.Header().Set("Retry-After", "5")
					httpx.Error(w, http.StatusServiceUnavailable, "busy", "الخدمة مزدحمة الآن، تُعاد المحاولة خلال ثوانٍ.", nil)
					return
				}
				select {
				case <-r.Context().Done():
					return
				case <-time.After(50 * time.Millisecond):
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

func full(pool *pgxpool.Pool) bool {
	s := pool.Stat()
	return s.AcquiredConns() >= s.MaxConns()
}
