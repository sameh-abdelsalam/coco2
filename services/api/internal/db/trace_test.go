package db

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func TestFailedQueriesSayWhy(t *testing.T) {
	var out bytes.Buffer
	tr := failedQueries{log: slog.New(slog.NewJSONHandler(&out, nil))}
	end := func(err error) string {
		out.Reset()
		ctx := tr.TraceQueryStart(context.Background(), nil, pgx.TraceQueryStartData{SQL: "SELECT\n\t1 FROM orders"})
		tr.TraceQueryEnd(ctx, nil, pgx.TraceQueryEndData{Err: err})
		return out.String()
	}
	if got := end(&pgconn.PgError{Code: "57014", Message: "statement timeout"}); !strings.Contains(got, "statement timeout") || !strings.Contains(got, "SELECT 1 FROM orders") {
		t.Fatalf("a failed statement was not explained: %s", got)
	}
	if got := end(&pgconn.PgError{Code: "22P02", Message: `invalid input: "01000000000"`}); got == "" || strings.Contains(got, "0100") {
		t.Fatalf("a typed value reached the log: %s", got)
	}
	out.Reset()
	tr.TraceConnectEnd(context.Background(), pgx.TraceConnectEndData{Err: &pgconn.PgError{Code: "53300", Message: "too many connections"}})
	if got := out.String(); !strings.Contains(got, "too many connections") {
		t.Fatalf("a refused connection was not explained: %s", got)
	}
	for _, err := range []error{nil, context.Canceled, &pgconn.PgError{Code: "23505"}} {
		if got := end(err); got != "" {
			t.Fatalf("%v should stay quiet: %s", err, got)
		}
	}
}
