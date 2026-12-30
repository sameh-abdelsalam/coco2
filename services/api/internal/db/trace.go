package db

import (
	"context"
	"errors"
	"log/slog"
	"strings"

	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// failedQueries writes every statement the database refused to the log, with the request's id. The
// handlers answer one generic error and drop its cause, so a 500 used to say nothing about why.
type failedQueries struct{ log *slog.Logger }

type sqlKey struct{}

func (failedQueries) TraceQueryStart(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryStartData) context.Context {
	return context.WithValue(ctx, sqlKey{}, d.SQL)
}

func (t failedQueries) TraceQueryEnd(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryEndData) {
	if d.Err == nil || errors.Is(d.Err, context.Canceled) || errors.Is(ctx.Err(), context.Canceled) {
		return // done, or the visitor left
	}
	code, message := "", d.Err.Error()
	var pg *pgconn.PgError
	if errors.As(d.Err, &pg) {
		if pg.Code == "23505" {
			return // already there (a phone, a code): the page says so
		}
		code, message = pg.Code, pg.Message
		if strings.HasPrefix(code, "22") {
			message = "bad value" // the message quotes what was typed, which may be a customer's
		}
	}
	sql, _ := ctx.Value(sqlKey{}).(string)
	sql = strings.Join(strings.Fields(sql), " ")
	if r := []rune(sql); len(r) > 200 {
		sql = string(r[:200])
	}
	// The statement never holds values: they travel apart ($1, $2).
	t.log.Warn("query_failed", "request_id", middleware.GetReqID(ctx), "code", code, "error", message, "sql", sql)
}
