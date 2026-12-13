package db_test

import (
	"context"
	"testing"

	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/testdb"
)

// While one copy runs a job, a second call of the same job skips it; another job still runs; once
// the first ends the job runs again.
func TestExclusive(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	inner, other, again := false, false, false
	err := db.Exclusive(ctx, pool, "test-job", func() error {
		if err := db.Exclusive(ctx, pool, "test-job", func() error { inner = true; return nil }); err != nil {
			return err
		}
		return db.Exclusive(ctx, pool, "test-other", func() error { other = true; return nil })
	})
	if err != nil {
		t.Fatal(err)
	}
	// A crash inside a job is an error, and its lock is free for the next turn.
	if err := db.Exclusive(ctx, pool, "test-job", func() error { panic("bad row") }); err == nil {
		t.Fatal("a crashed job reported no error")
	}
	if err := db.Exclusive(ctx, pool, "test-job", func() error { again = true; return nil }); err != nil {
		t.Fatal(err)
	}
	if inner || !other || !again {
		t.Fatalf("inner %v other %v again %v", inner, other, again)
	}
}
