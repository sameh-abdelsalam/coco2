package ratelimit

import (
	"context"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

// Limiter checks and increments rate-limit counters.
type Limiter interface {
	Allow(ctx context.Context, key string, limit int, window time.Duration) (allowed bool, remaining int, retryAfter time.Duration, err error)
}

// RedisLimiter implements Limiter using Redis INCR + EXPIRE.
type RedisLimiter struct {
	rdb *redis.Client
}

// NewRedisLimiter creates a Redis-backed rate limiter.
func NewRedisLimiter(rdb *redis.Client) *RedisLimiter {
	return &RedisLimiter{rdb: rdb}
}

var incrWindow = redis.NewScript(`local c = redis.call('INCR', KEYS[1])
if redis.call('PTTL', KEYS[1]) < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return c`)

func (l *RedisLimiter) Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, int, time.Duration, error) {
	if limit <= 0 {
		return true, 0, 0, nil
	}
	fullKey := fmt.Sprintf("koko:rate:%s", key)
	// Count and set the window in one step: a key left without an end (the expire call failing
	// after the count) used to block that address or store for ever (audit A2).
	count, err := incrWindow.Run(ctx, l.rdb, []string{fullKey}, window.Milliseconds()).Int64()
	if err != nil {
		return false, 0, 0, err
	}
	if int(count) > limit {
		ttl, err := l.rdb.TTL(ctx, fullKey).Result()
		if err != nil || ttl < 0 {
			ttl = window
		}
		return false, 0, ttl, nil
	}
	return true, limit - int(count), 0, nil
}
