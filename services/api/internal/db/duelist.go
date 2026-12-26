package db

import (
	"context"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// DueList is the stores with work waiting for one worker job, so a pass costs nothing for the
// others, however many there are. A trigger adds a store to Table (tenant_id, since) when its work is
// written; Done takes it off. One pass at a time uses a list; Done may be called for several stores at once.
type DueList struct {
	Table string // "wa_outbox_due"
	Has   string // SQL condition on the store $1: it has work waiting

	cursor  uuid.UUID
	resting time.Time
	mu      sync.Mutex // again: Done runs for several stores at once
	again   []cleared
}

type cleared struct {
	tid uuid.UUID
	at  time.Time
}

const (
	// dueSlice is how many stores one Check opens, dueRest how long it waits after the last store
	// before it starts over: the net for a mark lost any other way (a job stopped half way).
	dueSlice = 2000
	dueRest  = 10 * time.Minute
	// dueAgain is longer than any change that writes work.
	dueAgain = 10 * time.Second
)

// Check lists the stores whose mark was missed. The triggers write no mark (and take no lock) for a
// store already listed, so work being saved while Done took its store off is unmarked: a store
// taken off is looked at once more after dueAgain.
func (l *DueList) Check(ctx context.Context, pool *pgxpool.Pool) error {
	now := time.Now()
	for len(l.again) > 0 && now.Sub(l.again[0].at) >= dueAgain {
		if _, err := l.list(ctx, pool, l.again[0].tid, l.Has); err != nil {
			return err
		}
		l.again = l.again[1:]
	}
	if now.Before(l.resting) {
		return nil
	}
	rows, err := pool.Query(ctx, `SELECT t.id FROM tenants t WHERE t.id > $1 AND `+StoreOpen+` ORDER BY t.id LIMIT $2`, l.cursor, dueSlice)
	if err != nil {
		return err
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return err
	}
	for _, tid := range ids {
		if _, err := l.list(ctx, pool, tid, l.Has); err != nil {
			return err
		}
	}
	if len(ids) == dueSlice {
		l.cursor = ids[dueSlice-1]
	} else {
		l.cursor, l.resting = uuid.Nil, now.Add(dueRest)
	}
	return nil
}

// Stores are the listed stores that are open, the longest listed first; limit 0 is all of them.
func (l *DueList) Stores(ctx context.Context, pool *pgxpool.Pool, limit int) ([]uuid.UUID, error) {
	// A store can be listed twice: the triggers never wait for each other (migration 0132).
	rows, err := pool.Query(ctx, `SELECT d.tenant_id FROM `+l.Table+` d JOIN tenants t ON t.id = d.tenant_id WHERE `+StoreOpen+`
		GROUP BY d.tenant_id ORDER BY MIN(d.since) LIMIT NULLIF($1, 0)`, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
}

// Done takes a store off the list when nothing waits any more (has: the condition, usually l.Has);
// one still waiting goes to the end, so a large store never holds the others back.
func (l *DueList) Done(ctx context.Context, pool *pgxpool.Pool, tid uuid.UUID, has string) error {
	waits, err := l.list(ctx, pool, tid, has, `DELETE FROM `+l.Table+` WHERE tenant_id = $1`)
	if err == nil && !waits {
		l.mu.Lock()
		l.again = append(l.again, cleared{tid, time.Now()})
		l.mu.Unlock()
	}
	return err
}

// list adds the store when it has work, after the statements before; added says whether it did.
func (l *DueList) list(ctx context.Context, pool *pgxpool.Pool, tid uuid.UUID, has string, before ...string) (added bool, err error) {
	err = WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		for _, sql := range before {
			if _, err := tx.Exec(ctx, sql, tid); err != nil {
				return err
			}
		}
		tag, err := tx.Exec(ctx, `INSERT INTO `+l.Table+` (tenant_id) SELECT $1::uuid
			WHERE (`+has+`) AND NOT EXISTS (SELECT 1 FROM `+l.Table+` WHERE tenant_id = $1)`, tid)
		added = tag.RowsAffected() > 0
		return err
	})
	return added, err
}
