package db

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Migration struct {
	Version string
	UpSQL   string
	DownSQL string
}

// LoadMigrations reads paired *.up.sql and *.down.sql files from fsys, sorted by version.
func LoadMigrations(fsys fs.FS) ([]Migration, error) {
	entries, err := fs.ReadDir(fsys, ".")
	if err != nil {
		return nil, err
	}
	byVer := map[string]*Migration{}
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		name := e.Name()
		var ver string
		var isUp bool
		switch {
		case strings.HasSuffix(name, ".up.sql"):
			ver = strings.TrimSuffix(name, ".up.sql")
			isUp = true
		case strings.HasSuffix(name, ".down.sql"):
			ver = strings.TrimSuffix(name, ".down.sql")
		default:
			continue
		}
		b, err := fs.ReadFile(fsys, name)
		if err != nil {
			return nil, err
		}
		m := byVer[ver]
		if m == nil {
			m = &Migration{Version: ver}
			byVer[ver] = m
		}
		if isUp {
			m.UpSQL = string(b)
		} else {
			m.DownSQL = string(b)
		}
	}

	out := make([]Migration, 0, len(byVer))
	seen := map[string]string{}
	for _, m := range byVer {
		if m.UpSQL == "" || m.DownSQL == "" {
			return nil, fmt.Errorf("migration %s missing up or down sql", m.Version)
		}
		// Versions sort as text, so the number must be exactly four digits: a 99_x or
		// 103_x file would sort after 0102 and apply out of order, and two files with
		// one number (two branches both taking the next number) would apply in name
		// order instead of failing where a person can renumber one.
		if len(m.Version) < 6 || m.Version[4] != '_' || !isDigits(m.Version[:4]) {
			return nil, fmt.Errorf("migration %s is not named NNNN_name", m.Version)
		}
		if other, dup := seen[m.Version[:4]]; dup {
			return nil, fmt.Errorf("migrations %s and %s share number %s", other, m.Version, m.Version[:4])
		}
		seen[m.Version[:4]] = m.Version
		out = append(out, *m)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Version < out[j].Version })
	return out, nil
}

func isDigits(s string) bool {
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
	}
	return s != ""
}

// migrationConn takes the one connection a migration run uses: the advisory lock every
// server waits on (two servers starting together used to apply the same migration and one
// failed to start, audit A1), and no statement/lock timeouts while it runs (a migration,
// and the wait for another server's, may take longer than a request is allowed). The
// returned func unlocks, restores the timeouts and releases the connection.
func migrationConn(ctx context.Context, pool *pgxpool.Pool) (*pgxpool.Conn, func(), error) {
	conn, err := pool.Acquire(ctx)
	if err != nil {
		return nil, nil, err
	}
	release := func() {
		// A connection whose unlock failed is closed, so the lock never outlives the run.
		if _, err := conn.Exec(context.WithoutCancel(ctx), `SELECT pg_advisory_unlock(hashtext('coco-migrations'))`); err != nil {
			_ = conn.Conn().Close(context.WithoutCancel(ctx))
		}
		_, _ = conn.Exec(context.WithoutCancel(ctx), `RESET statement_timeout; RESET lock_timeout; RESET idle_in_transaction_session_timeout`)
		conn.Release()
	}
	if _, err := conn.Exec(ctx, `SET statement_timeout = 0; SET lock_timeout = 0; SET idle_in_transaction_session_timeout = 0`); err != nil {
		release()
		return nil, nil, err
	}
	if _, err := conn.Exec(ctx, `SELECT pg_advisory_lock(hashtext('coco-migrations'))`); err != nil {
		release()
		return nil, nil, err
	}
	if _, err := conn.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`); err != nil {
		release()
		return nil, nil, err
	}
	return conn, release, nil
}

// MigrateUp applies all pending migrations in order, one server at a time.
func MigrateUp(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS) error {
	conn, release, err := migrationConn(ctx, pool)
	if err != nil {
		return err
	}
	defer release()
	migs, err := LoadMigrations(fsys)
	if err != nil {
		return err
	}
	for _, m := range migs {
		var exists bool
		if err := conn.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = $1)`, m.Version).Scan(&exists); err != nil {
			return err
		}
		if exists {
			continue
		}
		if err := applyUp(ctx, conn, m); err != nil {
			return fmt.Errorf("apply migration %s: %w", m.Version, err)
		}
	}
	return nil
}

// migrationLockTries waits of 3 s: about 23 s in all, inside the 30 s a deploy waits for the API.
const migrationLockTries = 6

// applyUp runs one migration in one transaction. A table busy with a long query is waited for only
// a few seconds at a time: every request to it queues behind the waiting change, so the change
// steps back, lets them through and tries again (no stop during a deploy, 2026-12-21).
func applyUp(ctx context.Context, conn *pgxpool.Conn, m Migration) error {
	for try := 1; ; try++ {
		err := pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `SET LOCAL lock_timeout = '3s'`); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, m.UpSQL); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, `INSERT INTO schema_migrations (version) VALUES ($1)`, m.Version)
			return err
		})
		var pg *pgconn.PgError
		if err == nil || try == migrationLockTries || !errors.As(err, &pg) ||
			(pg.Code != "55P03" && pg.Code != "40P01") { // the lock wait ended, or it and a request waited for each other
			return err
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(time.Second):
		}
	}
}

// MigrateDown rolls back applied migrations in reverse order, under the same lock and
// timeouts as MigrateUp: a rollback racing a starting server, or cut by the 60 s statement
// timeout, left the schema half rolled back.
func MigrateDown(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS) error {
	conn, release, err := migrationConn(ctx, pool)
	if err != nil {
		return err
	}
	defer release()
	migs, err := LoadMigrations(fsys)
	if err != nil {
		return err
	}
	for i := len(migs) - 1; i >= 0; i-- {
		m := migs[i]
		var exists bool
		if err := conn.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = $1)`, m.Version).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			continue
		}
		tx, err := conn.Begin(ctx)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, m.DownSQL); err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("rollback migration %s: %w", m.Version, err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM schema_migrations WHERE version = $1`, m.Version); err != nil {
			_ = tx.Rollback(ctx)
			return err
		}
		if err := tx.Commit(ctx); err != nil {
			return err
		}
	}
	return nil
}
