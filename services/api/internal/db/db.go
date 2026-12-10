package db

import (
	"context"
	"fmt"
	"runtime"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// OpenPool connects to PostgreSQL and verifies connectivity.
//
// The pool follows the server's size (quality P02): four connections per CPU, at least 10, unless
// the address sets pool_max_conns itself. pgx's own default (one per CPU, at least 4) made every
// request wait behind a few slow ones in the load test of 2026-12-03 (p50 10 s at 100 in flight).
func OpenPool(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}
	if !strings.Contains(databaseURL, "pool_max_conns") {
		cfg.MaxConns = int32(PoolSize(runtime.NumCPU()))
	}
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("connect database: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}
	return pool, nil
}

// PoolSize is the number of database connections of one program on a server with cpus CPUs.
func PoolSize(cpus int) int { return max(10, 4*cpus) }

// WithTenantTx runs fn inside a transaction with app.current_tenant_id set for PostgreSQL RLS.
func WithTenantTx(ctx context.Context, pool *pgxpool.Pool, tenantID uuid.UUID, fn func(pgx.Tx) error) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, "SELECT set_config('app.current_tenant_id', $1, true)", tenantID.String()); err != nil {
		return err
	}
	t := &tenantTx{Tx: tx}
	if err := fn(t); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	for _, f := range t.after {
		f()
	}
	return nil
}

// tenantTx runs work registered with AfterCommit (live events) only once the transaction commits.
type tenantTx struct {
	pgx.Tx
	after []func()
}

// AfterCommit registers f to run after a successful commit; a rollback drops it.
func (t *tenantTx) AfterCommit(f func()) { t.after = append(t.after, f) }
