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
	counting map[string]*turn // reports being counted now
}

type keptReport struct {
	version string    // "" when it is not kept for later
	from    time.Time // when its count began
	data    any
}

func NewHandler(store *Store) *Handler {
	return &Handler{store: store, share: fairshare.NewPerStore(2, auth.TenantID), slots: db.NewSlots(store.pool),
		kept: map[string]keptReport{}, counting: map[string]*turn{}}
}

// answer writes one report of the asked period. With keep, the same report asked again (a team with
// the page open reads it after each change) is counted once while the store's version stays
// (events.StoreVersion, grown by every write), also when they ask together. Without Redis, and for a
// report that is not kept, only those who wait for it together share a count.
func (h *Handler) answer(w http.ResponseWriter, r *http.Request, name string, keep bool,
	read func(ctx context.Context, tid uuid.UUID, start, end time.Time) (any, error)) {
	start, end, ok := h.periodOf(w, r)
	if !ok {
		return
	}
	tid := auth.TenantID(r)
	key := fmt.Sprintf("%s|%s|%d|%d", name, tid, start.Unix(), end.Unix())
	// The version is read before the count, so a change during it is counted again next time.
	version := ""
	if keep {
		version, _ = events.StoreVersion(r.Context(), tid.String()) // "" when Redis cannot say
	}
	data, err := h.count(r.Context(), tid, key, version, func() (any, error) { return read(r.Context(), tid, start, end) })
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
func (h *Handler) count(ctx context.Context, tid uuid.UUID, key, version string, read func() (any, error)) (any, error) {
	asked := time.Now()
	if data, ok := h.fresh(key, version, asked); ok {
		return data, nil
	}
	done, err := h.turn(ctx, key)
	if err != nil {
		return nil, err
	}
	defer done()
	if data, ok := h.fresh(key, version, asked); ok { // counted by one before, while this one waited
		return data, nil
	}
	wait, cancel := context.WithTimeout(ctx, turnWait)
	defer cancel()
	leave, err := h.share.Take(wait, tid)
	if err != nil {
		return nil, db.ErrBusy
	}
	defer leave()
	release, err := h.slots.Take(ctx)
	if err != nil {
		return nil, err
	}
	defer release()
	from := time.Now()
	data, err := read()
	if err == nil {
		h.keep(key, keptReport{version: version, from: from, data: data})
	}
	return data, err
}

// fresh gives the kept report when the store did not change since, or when its count began after
// this request was asked: a crowd asking for one report of a busy store costs two counts, not one each.
func (h *Handler) fresh(key, version string, asked time.Time) (any, bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	k, ok := h.kept[key]
	same := version != "" && k.version == version && time.Since(k.from) < keepFor
	return k.data, ok && (same || k.from.After(asked))
}

// turnWait bounds the wait for others counting the same report, and the wait for the store's own
// places; then the page is told to come back.
const turnWait = 20 * time.Second

type turn struct {
	done    chan struct{}
	waiting int
}

// turn lets one request at a time count a report. When the one counting leaves, the next takes over.
func (h *Handler) turn(ctx context.Context, key string) (done func(), err error) {
	limit := time.After(turnWait)
	for {
		h.mu.Lock()
		running := h.counting[key]
		if running == nil {
			mine := &turn{done: make(chan struct{})}
			h.counting[key] = mine
			h.mu.Unlock()
			return func() {
				h.mu.Lock()
				delete(h.counting, key)
				h.mu.Unlock()
				close(mine.done)
			}, nil
		}
		running.waiting++
		h.mu.Unlock()
		select {
		case <-running.done:
		case <-limit:
			return nil, db.ErrBusy
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
}

// keep holds a report for the next to ask; one with no version (never kept, or no Redis) only when
// others wait for it now. Old ones are dropped each time.
func (h *Handler) keep(key string, k keptReport) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for old, o := range h.kept {
		if time.Since(o.from) >= keepFor {
			delete(h.kept, old)
		}
	}
	if t := h.counting[key]; k.version != "" || (t != nil && t.waiting > 0) {
		h.kept[key] = k
	}
}
