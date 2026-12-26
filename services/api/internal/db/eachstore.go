package db

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/google/uuid"
	"golang.org/x/sync/errgroup"
)

const (
	// storesAtOnce: stores one worker job serves at once, so one slow receiver never holds the rest;
	// low enough to stay inside Meta's app limits and the worker's database connections.
	storesAtOnce = 8
	// StoreTurn is how long one store may keep sending in a pass. What it did not reach goes back in
	// line: a merchant's website that hangs 15 seconds on each of 50 calls held every other store's
	// messages for 12 minutes (review 2026-12-26).
	StoreTurn = 10 * time.Second
)

// EachStore runs fn for every store, storesAtOnce at a time. One store's error or crash is collected
// and never stops the others.
func EachStore(ctx context.Context, job string, stores []uuid.UUID, fn func(context.Context, uuid.UUID) error) []error {
	var mu sync.Mutex
	var errs []error
	var g errgroup.Group
	g.SetLimit(storesAtOnce)
	for _, tid := range stores {
		if ctx.Err() != nil {
			break
		}
		g.Go(func() error {
			if err := Guard(job, func() error { return fn(ctx, tid) }); err != nil {
				mu.Lock()
				defer mu.Unlock()
				errs = append(errs, fmt.Errorf("store %s: %w", tid, err))
			}
			return nil
		})
	}
	_ = g.Wait()
	return errs
}
