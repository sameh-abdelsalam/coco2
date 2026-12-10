package db

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Exclusive runs fn only when no other worker copy runs the job of the same name (C8): a
// PostgreSQL advisory lock held on one connection for the run. The other copy skips this turn and
// takes the job over when this copy stops (the lock ends with its connection).
func Exclusive(ctx context.Context, pool *pgxpool.Pool, name string, fn func() error) error {
	conn, err := pool.Acquire(ctx)
	if err != nil {
		return err
	}
	defer conn.Release()
	var got bool
	if err := conn.QueryRow(ctx, `SELECT pg_try_advisory_lock(hashtext('job:' || $1))`, name).Scan(&got); err != nil || !got {
		return err
	}
	defer func() {
		// A connection whose unlock failed is closed, so the lock never outlives the run.
		if _, err := conn.Exec(context.WithoutCancel(ctx), `SELECT pg_advisory_unlock(hashtext('job:' || $1))`, name); err != nil {
			_ = conn.Conn().Close(context.WithoutCancel(ctx))
		}
	}()
	return fn()
}
