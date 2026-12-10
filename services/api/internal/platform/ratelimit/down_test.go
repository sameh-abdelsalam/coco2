package ratelimit

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
)

// Redis down: the first call fails, the next ones answer errDown at once (no wait per request).
func TestDownRedisAnswersAtOnce(t *testing.T) {
	l := NewRedisLimiter(redis.NewClient(&redis.Options{Addr: "127.0.0.1:1", DialTimeout: 100 * time.Millisecond, MaxRetries: -1}))
	ctx := context.Background()
	if _, _, _, err := l.Allow(ctx, "k", 5, time.Minute); err == nil {
		t.Fatal("want an error from a dead Redis")
	}
	start := time.Now()
	if _, _, _, err := l.Allow(ctx, "k", 5, time.Minute); !errors.Is(err, errDown) || time.Since(start) > 20*time.Millisecond {
		t.Fatalf("second call: %v after %v", err, time.Since(start))
	}
}
