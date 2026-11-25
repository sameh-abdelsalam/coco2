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

func (l *RedisLimiter) Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, int, time.Duration, error) {
	if limit <= 0 {
		return true, 0, 0, nil
	}
	fullKey := fmt.Sprintf("koko:rate:%s", key)
	count, err := l.rdb.Incr(ctx, fullKey).Result()
	if err != nil {
		return false, 0, 0, err
	}
	if count == 1 {
		_ = l.rdb.Expire(ctx, fullKey, window).Err()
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
