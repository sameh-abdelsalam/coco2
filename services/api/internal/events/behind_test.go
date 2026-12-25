package events

import (
	"context"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

// A change saved while Redis does not answer: the store's pages are told to read again after it.
func TestMissedChangeEndsInAReset(t *testing.T) {
	u := os.Getenv("TEST_REDIS_URL")
	if u == "" {
		t.Skip("TEST_REDIS_URL is not set: skipping a test that needs Redis")
	}
	o, err := redis.ParseURL(u)
	if err != nil {
		t.Fatal(err)
	}
	up, down := redis.NewClient(o), redis.NewClient(&redis.Options{Addr: "127.0.0.1:1", MaxRetries: -1})
	t.Cleanup(func() { Use(nil); downUntil.Store(0); _ = up.Close(); _ = down.Close() })

	first, second := uuid.New(), uuid.New()
	Use(down)
	Publish(first, "products.changed", nil)  // fails
	Publish(second, "products.changed", nil) // skipped: Redis just failed
	behindTimer.Stop()                       // the test goes on by itself, not after downFor
	Use(up)
	downUntil.Store(0)
	tellBehind()
	for _, tid := range []uuid.UUID{first, second} {
		xs, err := up.XRange(context.Background(), key(tid.String()), "-", "+").Result()
		if err != nil || len(xs) != 1 || !strings.Contains(xs[0].Values["d"].(string), `"reset"`) {
			t.Fatalf("stream after Redis is back: %v %v", xs, err)
		}
		if v, _ := StoreVersion(context.Background(), tid.String()); v != "1" {
			t.Fatalf("version = %s, want 1", v)
		}
	}
	if len(behind) != 0 {
		t.Fatalf("still behind: %v", behind)
	}
}
