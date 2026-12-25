package reports

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/httpx"
)

// keepFor bounds a kept report: a few things change with time alone, and a change made while Redis
// was not answering does not grow the store's version.
const keepFor = 20 * time.Second

type Handler struct {
	store *Store
	slots db.Slots
	mu    sync.Mutex
	kept  map[string]keptReport
}

type keptReport struct {
	version string
	at      time.Time
	data    any
}

func NewHandler(store *Store) *Handler {
	return &Handler{store: store, slots: db.NewSlots(store.pool), kept: map[string]keptReport{}}
}

// answer writes one report of the asked period. With keep, the same report asked again (a team with
// the page open reads it after each change) is counted once while the store's version stays
// (events.StoreVersion, grown by every write). Without Redis it is counted each time.
func (h *Handler) answer(w http.ResponseWriter, r *http.Request, name string, keep bool,
	read func(ctx context.Context, tid uuid.UUID, start, end time.Time) (any, error)) {
	start, end, ok := h.periodOf(w, r)
	if !ok {
		return
	}
	tid := auth.TenantID(r)
	key := fmt.Sprintf("%s|%s|%d|%d", name, tid, start.Unix(), end.Unix())
	// The version is read before the count, so a change during it is counted again next time.
	version, known := "", false
	if keep {
		version, known = events.StoreVersion(r.Context(), tid.String())
	}
	if known {
		h.mu.Lock()
		k, ok := h.kept[key]
		h.mu.Unlock()
		if ok && k.version == version && time.Since(k.at) < keepFor {
			httpx.JSON(w, http.StatusOK, map[string]any{"data": k.data})
			return
		}
	}
	release, err := h.slots.Take(r.Context())
	if err != nil {
		db.Busy(w, r)
		return
	}
	defer release()
	data, err := read(r.Context(), tid, start, end)
	if err != nil {
		httpx.Internal(w)
		return
	}
	if known {
		h.keep(key, keptReport{version: version, at: time.Now(), data: data})
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": data})
}

func (h *Handler) keep(key string, k keptReport) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.kept) >= 200 {
		for old, o := range h.kept {
			if time.Since(o.at) >= keepFor {
				delete(h.kept, old)
			}
		}
	}
	h.kept[key] = k
}
