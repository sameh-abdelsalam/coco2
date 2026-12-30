package db

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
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

// CleanStores runs one deleting statement ($1 is the store) in every store; the worker's hourly
// clean-ups use it. One store's failure never leaves the others uncleaned.
func CleanStores(ctx context.Context, pool *pgxpool.Pool, statement string) error {
	rows, err := pool.Query(ctx, `SELECT id FROM tenants`)
	if err != nil {
		return err
	}
	stores, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return err
	}
	return errors.Join(EachStore(ctx, "cleanup", stores, func(ctx context.Context, tid uuid.UUID) error {
		return WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, statement, tid)
			return err
		})
	})...)
}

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
