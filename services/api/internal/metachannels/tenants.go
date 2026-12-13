package metachannels

import (
	"context"
	"fmt"
	"sync"

	"github.com/google/uuid"
	"golang.org/x/sync/errgroup"

	"coco/services/api/internal/db"
)

// tenantWorkers: stores worked at once by a Meta loop, so one slow Graph answer never holds the
// rest and many stores finish in one pass; low enough to stay inside Meta's app rate limits.
const tenantWorkers = 8

// forTenants runs fn for each store the query names, tenantWorkers at a time, and adds up what
// fn did. One store's error is collected and never stops the others.
func (s *Sender) forTenants(ctx context.Context, query string, fn func(context.Context, uuid.UUID) (int, error)) (int, []error) {
	rows, err := s.pool.Query(ctx, query)
	if err != nil {
		return 0, []error{err}
	}
	var tenants []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return 0, []error{err}
		}
		tenants = append(tenants, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, []error{err}
	}
	var mu sync.Mutex
	n := 0
	var errs []error
	var g errgroup.Group
	g.SetLimit(tenantWorkers)
	for _, tid := range tenants {
		if ctx.Err() != nil {
			break
		}
		g.Go(func() error {
			var done int
			err := db.Guard("meta store", func() (err error) { done, err = fn(ctx, tid); return err })
			mu.Lock()
			defer mu.Unlock()
			n += done
			if err != nil {
				errs = append(errs, fmt.Errorf("store %s: %w", tid, err))
			}
			return nil
		})
	}
	_ = g.Wait()
	return n, errs
}
