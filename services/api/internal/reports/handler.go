package reports

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/ttlcache"
)

type Handler struct {
	store *Store
	slots db.Slots
	// kept answers of a store that did not change since; a minute at most, as a few things change
	// with time alone.
	kept *ttlcache.Cache[any]
}

func NewHandler(store *Store) *Handler {
	return &Handler{store: store, slots: db.NewSlots(store.pool), kept: ttlcache.New[any](time.Minute)}
}

// answer writes one report of the asked period. With keep, the same report asked again (or by
// several people at once) is counted once while the store's version stays (events.StoreVersion: any
// write grows it, so a kept answer is never older than the last change). Without Redis it is counted
// each time.
func (h *Handler) answer(w http.ResponseWriter, r *http.Request, name string, keep bool,
	read func(ctx context.Context, tid uuid.UUID, start, end time.Time) (any, error)) {
	start, end, ok := h.periodOf(w, r)
	if !ok {
		return
	}
	tid := auth.TenantID(r)
	count := func(ctx context.Context) (any, error) {
		release, err := h.slots.Take(ctx)
		if err != nil {
			return nil, err
		}
		defer release()
		return read(ctx, tid, start, end)
	}
	version, known := "", false
	if keep {
		version, known = events.StoreVersion(r.Context(), tid.String())
	}
	var v any
	var err error
	if known {
		// Others may be waiting for this answer: it goes on when the first asker leaves.
		ctx := context.WithoutCancel(r.Context())
		v, err = h.kept.Get(fmt.Sprintf("%s|%s|%d|%d|%s", name, tid, start.Unix(), end.Unix(), version), func() (any, error) { return count(ctx) })
	} else {
		v, err = count(r.Context())
	}
	switch {
	case errors.Is(err, db.ErrBusy):
		db.Busy(w, r)
	case err != nil:
		httpx.Internal(w)
	default:
		httpx.JSON(w, http.StatusOK, map[string]any{"data": v})
	}
}
