// Package idempotency makes a retried write safe: a request sent again with the same
// Idempotency-Key header gets the first answer back instead of running twice (no second order
// when the merchant's connection drops and the dashboard retries).
package idempotency

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// Header is the request header that carries the key (one fresh key per user action).
const Header = "Idempotency-Key"

// Middleware replays stored answers for repeated keys. tenantOf reads the request's tenant.
// Keys are kept per tenant in the idempotency_keys table.
func Middleware(pool *pgxpool.Pool, tenantOf func(*http.Request) uuid.UUID) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			key := r.Header.Get(Header)
			if key == "" || r.Method == http.MethodGet || r.Method == http.MethodHead {
				next.ServeHTTP(w, r)
				return
			}
			if len(key) > 200 {
				httpx.Error(w, http.StatusBadRequest, "bad_request", "مفتاح الطلب طويل جدًا.", nil)
				return
			}
			tid := tenantOf(r)
			if tid == uuid.Nil {
				httpx.Internal(w)
				return
			}
			prev, claimed, err := claim(r.Context(), pool, tid, key, r.Method, r.URL.Path)
			if err != nil {
				httpx.Internal(w)
				return
			}
			if !claimed {
				replay(w, prev, r)
				return
			}
			rec := &recorder{ResponseWriter: w, status: http.StatusOK}
			// A panic in the handler released nothing, so a retry answered «قيد التنفيذ» for ever
			// (audit A4): the key is released and the panic goes on to the recoverer.
			defer func() {
				if p := recover(); p != nil {
					_ = release(context.WithoutCancel(r.Context()), pool, tid, key)
					panic(p)
				}
			}()
			next.ServeHTTP(rec, r)
			// A server error may succeed on retry, so its key is released; anything else is final.
			// If storing the answer fails, the claim is kept: a retry then answers in-progress
			// instead of running the write a second time.
			if rec.status >= 500 {
				_ = release(context.WithoutCancel(r.Context()), pool, tid, key)
				return
			}
			_ = store(context.WithoutCancel(r.Context()), pool, tid, key, rec.status, rec.body.Bytes())
		})
	}
}

type stored struct {
	method, path string
	status       int
	body         []byte
}

func claim(ctx context.Context, pool *pgxpool.Pool, tid uuid.UUID, key, method, path string) (stored, bool, error) {
	var s stored
	claimed := false
	err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `INSERT INTO idempotency_keys (tenant_id, key, method, path, status_code)
			VALUES ($1, $2, $3, $4, 0) ON CONFLICT (tenant_id, key) DO NOTHING`, tid, key, method, path)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 1 {
			claimed = true
			return nil
		}
		var body []byte
		err = tx.QueryRow(ctx, `SELECT method, path, status_code, response_body FROM idempotency_keys
			WHERE tenant_id = $1 AND key = $2`, tid, key).Scan(&s.method, &s.path, &s.status, &body)
		if err != nil {
			return err
		}
		s.body = body
		// A claim left in progress by a process that stopped is taken over after ten
		// minutes, instead of refusing the retry until the daily cleanup.
		if s.status == 0 && s.method == method && s.path == path {
			tag, err := tx.Exec(ctx, `UPDATE idempotency_keys SET created_at = NOW()
				WHERE tenant_id = $1 AND key = $2 AND status_code = 0 AND created_at < NOW() - INTERVAL '10 minutes'`, tid, key)
			if err != nil {
				return err
			}
			claimed = tag.RowsAffected() == 1
		}
		return nil
	})
	return s, claimed, err
}

func replay(w http.ResponseWriter, s stored, r *http.Request) {
	switch {
	case s.method != r.Method || s.path != r.URL.Path:
		httpx.Error(w, http.StatusUnprocessableEntity, "idempotency_mismatch", "استُخدم مفتاح الطلب نفسه لعملية أخرى.", nil)
	case s.status == 0:
		httpx.Error(w, http.StatusConflict, "in_progress", "الطلب نفسه قيد التنفيذ الآن.", nil)
	default:
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Idempotent-Replay", "true")
		w.WriteHeader(s.status)
		_, _ = w.Write(s.body)
	}
}

func store(ctx context.Context, pool *pgxpool.Pool, tid uuid.UUID, key string, status int, body []byte) error {
	var jsonBody any
	if json.Valid(body) {
		jsonBody = json.RawMessage(body)
	}
	return db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE idempotency_keys SET status_code = $3, response_body = $4
			WHERE tenant_id = $1 AND key = $2`, tid, key, status, jsonBody)
		return err
	})
}

func release(ctx context.Context, pool *pgxpool.Pool, tid uuid.UUID, key string) error {
	return db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `DELETE FROM idempotency_keys WHERE tenant_id = $1 AND key = $2`, tid, key)
		return err
	})
}

// recorder keeps a copy of the answer so it can be replayed.
type recorder struct {
	http.ResponseWriter
	status int
	body   bytes.Buffer
	wrote  bool
}

func (r *recorder) WriteHeader(code int) {
	if r.wrote {
		return
	}
	r.wrote = true
	r.status = code
	r.ResponseWriter.WriteHeader(code)
}

func (r *recorder) Write(b []byte) (int, error) {
	if !r.wrote {
		r.WriteHeader(http.StatusOK)
	}
	if r.body.Len() < 1<<20 {
		keep := b
		if room := (1 << 20) - r.body.Len(); len(keep) > room {
			keep = keep[:room]
		}
		r.body.Write(keep)
	}
	return r.ResponseWriter.Write(b)
}

// Cleanup deletes keys older than a day in every store (run by the worker): a retry comes within
// seconds, and the table used to grow by one row per dashboard write for ever (audit A3).
func Cleanup(ctx context.Context, pool *pgxpool.Pool) error {
	rows, err := pool.Query(ctx, `SELECT id FROM tenants`)
	if err != nil {
		return err
	}
	tenants, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return err
	}
	var firstErr error
	for _, tid := range tenants {
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `DELETE FROM idempotency_keys WHERE tenant_id = $1 AND created_at < NOW() - INTERVAL '1 day'`, tid)
			return err
		}); err != nil && firstErr == nil {
			firstErr = err // one store's failure must not leave every later store uncleaned
		}
	}
	return firstErr
}
