package db

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"runtime"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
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
	// A stuck query or a transaction left open never holds a connection and its locks for ever (C3):
	// the database ends them. Generous, as the nightly tier refresh of a big store runs tens of seconds.
	// No jit: compiling a report's query takes longer than it saves on reads of one store.
	for k, v := range map[string]string{"statement_timeout": "60s", "idle_in_transaction_session_timeout": "60s", "lock_timeout": "15s", "jit": "off"} {
		if _, set := cfg.ConnConfig.RuntimeParams[k]; !set {
			cfg.ConnConfig.RuntimeParams[k] = v
		}
	}
	cfg.ConnConfig.Tracer = failedQueries{log: slog.Default()}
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
	// The store goes with BEGIN in one trip to the database: every request of the platform makes at least
	// one of these. A uuid's own text has nothing to escape.
	tx, err := pool.BeginTx(ctx, pgx.TxOptions{BeginQuery: "BEGIN; SET LOCAL app.current_tenant_id = '" + tenantID.String() + "'"})
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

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

// WithTenantReport is WithTenantTx for reads that sum a whole period. PostgreSQL keeps one plan of a
// repeated query for every store, guessed for a small one; on a store of 200,000 orders that plan took
// 3.3 s and its own plan 0.11 s (real server, 2027-01-02). Here each query is planned for its store.
func WithTenantReport(ctx context.Context, pool *pgxpool.Pool, tenantID uuid.UUID, fn func(pgx.Tx) error) error {
	return WithTenantTx(ctx, pool, tenantID, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SET LOCAL plan_cache_mode = force_custom_plan`); err != nil {
			return err
		}
		return fn(tx)
	})
}

// WithTenantTxAgain is WithTenantTx for a change that locks several rows (stock, numbers, customers):
// when the database ends it because it and another change waited for each other (nothing was saved),
// it runs again, unseen by the user. fn may run more than once, so it starts from its own copies.
func WithTenantTxAgain(ctx context.Context, pool *pgxpool.Pool, tenantID uuid.UUID, fn func(pgx.Tx) error) error {
	for try := 1; ; try++ {
		err := WithTenantTx(ctx, pool, tenantID, fn)
		var pg *pgconn.PgError
		if try == 3 || !errors.As(err, &pg) || pg.Code != "40P01" {
			return err
		}
	}
}

// tenantTx runs work registered with AfterCommit (live events) only once the transaction commits.
type tenantTx struct {
	pgx.Tx
	after []func()
}

// AfterCommit registers f to run after a successful commit; a rollback drops it.
func (t *tenantTx) AfterCommit(f func()) { t.after = append(t.after, f) }
