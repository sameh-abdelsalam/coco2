package events

import (
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
)

// AnnounceWrites announces every successful dashboard write as "<area>.changed", the area being
// the first part of the address after /admin (products, customers, meta, settings ...), with the
// record id when the address names one. So no save anywhere is missed: a new route is live by
// itself, and the open pages of that area read again. tenant gives the signed-in store.
func AnnounceWrites(tenant func(*http.Request) uuid.UUID) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method == http.MethodGet || r.Method == http.MethodHead || r.Method == http.MethodOptions {
				next.ServeHTTP(w, r)
				return
			}
			ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
			next.ServeHTTP(ww, r)
			if s := ww.Status(); s < 200 || s >= 300 {
				return
			}
			if area, id := areaOf(r.URL.Path); area != "" {
				Publish(tenant(r), area+".changed", changed{ID: id})
			}
		})
	}
}

type changed struct {
	ID string `json:"id,omitempty"`
}

// areaOf reads ".../admin/<area>[/<id>]/...": the area, and the id when it is one.
func areaOf(path string) (area, id string) {
	_, rest, ok := strings.Cut(path, "/admin/")
	if !ok {
		return "", ""
	}
	parts := strings.Split(rest, "/")
	if len(parts) > 1 {
		if _, err := uuid.Parse(parts[1]); err == nil {
			id = parts[1]
		}
	}
	return parts[0], id
}
