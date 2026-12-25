package reports

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/fairshare"
	"coco/services/api/internal/platform/httpx"
)

// keepFor bounds a kept report: a few things change with time alone, and a change made while Redis
// was not answering does not grow the store's version.
const keepFor = 20 * time.Second

type Handler struct {
	store *Store
	// Two places a store, so one store never holds every report place on this server (slots), and its
	// reports never hold up its bulk work.
	share    *fairshare.PerStore
	slots    db.Slots
	mu       sync.Mutex
	kept     map[string]keptReport
	counting map[string]chan struct{} // reports being counted now; closed when done
}

type keptReport struct {
	version string
	at      time.Time
	data    any
}

func NewHandler(store *Store) *Handler {
	return &Handler{store: store, share: fairshare.NewPerStore(2, auth.TenantID), slots: db.NewSlots(store.pool),
		kept: map[string]keptReport{}, counting: map[string]chan struct{}{}}
}

// answer writes one report of the asked period. With keep, the same report asked again (a team with
// the page open reads it after each change) is counted once while the store's version stays
// (events.StoreVersion, grown by every write), also when they ask together. Without Redis it is
// counted each time.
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
	data, err := h.count(r.Context(), tid, key, version, known, func() (any, error) { return read(r.Context(), tid, start, end) })
	switch {
	case errors.Is(err, db.ErrBusy) || r.Context().Err() != nil:
		db.Busy(w, r)
	case err != nil:
		httpx.Internal(w)
	default:
		httpx.JSON(w, http.StatusOK, map[string]any{"data": data})
	}
}

// count returns the kept report or counts it. Its places are given back before the answer is
// written, so a slow phone reading it holds none.
func (h *Handler) count(ctx context.Context, tid uuid.UUID, key, version string, known bool, read func() (any, error)) (any, error) {
	if known {
		if data, ok := h.fresh(key, version); ok {
			return data, nil
		}
		done, err := h.turn(ctx, key)
		if err != nil {
			return nil, err
		}
		defer done()
		if data, ok := h.fresh(key, version); ok { // counted by the one before
			return data, nil
		}
	}
	leave, err := h.share.Take(ctx, tid)
	if err != nil {
		return nil, err
	}
	defer leave()
	release, err := h.slots.Take(ctx)
	if err != nil {
		return nil, err
	}
	defer release()
	data, err := read()
	if err == nil && known {
		h.keep(key, keptReport{version: version, at: time.Now(), data: data})
	}
	return data, err
}

func (h *Handler) fresh(key, version string) (any, bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	k, ok := h.kept[key]
	return k.data, ok && k.version == version && time.Since(k.at) < keepFor
}

// turn lets one request at a time count a report. When the one counting leaves, the next takes over.
func (h *Handler) turn(ctx context.Context, key string) (done func(), err error) {
	for {
		h.mu.Lock()
		running, busy := h.counting[key]
		if !busy {
			mine := make(chan struct{})
			h.counting[key] = mine
			h.mu.Unlock()
			return func() {
				h.mu.Lock()
				delete(h.counting, key)
				h.mu.Unlock()
				close(mine)
			}, nil
		}
		h.mu.Unlock()
		select {
		case <-running:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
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
