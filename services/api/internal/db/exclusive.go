package db

import (
	"context"
	"fmt"
	"log/slog"
	"runtime/debug"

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
	return Guard(name, fn)
}

// Guard runs fn and turns a crash inside it into an error with its place in the log. The worker's
// jobs share one process: without it one bad row would stop every other job, again at each restart.
func Guard(name string, fn func() error) (err error) {
	defer func() {
		if p := recover(); p != nil {
			slog.Error("job crashed", "job", name, "panic", p, "stack", string(debug.Stack()))
			err = fmt.Errorf("%s crashed: %v", name, p)
		}
	}()
	return fn()
}
