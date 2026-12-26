package metachannels

import (
	"context"
	"sync/atomic"

	"github.com/google/uuid"

	"coco/services/api/internal/db"
)

// forTenants runs fn for each store the query names (db.EachStore) and adds up what fn did.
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
	var n atomic.Int64
	errs := db.EachStore(ctx, "meta store", tenants, func(ctx context.Context, tid uuid.UUID) error {
		done, err := fn(ctx, tid)
		n.Add(int64(done))
		return err
	})
	return int(n.Load()), errs
}
