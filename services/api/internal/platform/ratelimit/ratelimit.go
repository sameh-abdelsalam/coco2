package ratelimit

import (
	"context"
	"errors"
	"fmt"
	"sync/atomic"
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
	// downUntil (unix ms): after Redis failed, calls answer errDown at once for downFor, so an
	// outage costs one wait, not one per request; callers then count in memory or let it pass (C7).
	downUntil atomic.Int64
}

const downFor = 5 * time.Second

var errDown = errors.New("ratelimit: redis down")

// NewRedisLimiter creates a Redis-backed rate limiter.
func NewRedisLimiter(rdb *redis.Client) *RedisLimiter {
	return &RedisLimiter{rdb: rdb}
}

var incrWindow = redis.NewScript(`local c = redis.call('INCR', KEYS[1])
if redis.call('PTTL', KEYS[1]) < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return c`)

func (l *RedisLimiter) Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, int, time.Duration, error) {
	if limit <= 0 || window <= 0 {
		return false, 0, 0, errors.New("ratelimit: limit and window must be positive")
	}
	if time.Now().UnixMilli() < l.downUntil.Load() {
		return false, 0, 0, errDown
	}
	fullKey := fmt.Sprintf("coco:rate:%s", key)
	// Count and set the window in one step: a key left without an end (the expire call failing
	// after the count) used to block that address or store for ever (audit A2).
	count, err := incrWindow.Run(ctx, l.rdb, []string{fullKey}, window.Milliseconds()).Int64()
	if err != nil {
		if ctx.Err() == nil { // a request that left is not Redis down
			l.downUntil.Store(time.Now().Add(downFor).UnixMilli())
		}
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

// Count reads a counter without adding to it (0 when it does not exist or its window ended).
func (l *RedisLimiter) Count(ctx context.Context, key string) (int, error) {
	if time.Now().UnixMilli() < l.downUntil.Load() {
		return 0, errDown
	}
	n, err := l.rdb.Get(ctx, "coco:rate:"+key).Int()
	if err == redis.Nil {
		return 0, nil
	}
	return n, err
}

// Clear removes a counter, ending its window at once.
func (l *RedisLimiter) Clear(ctx context.Context, key string) error {
	if time.Now().UnixMilli() < l.downUntil.Load() {
		return errDown
	}
	return l.rdb.Del(ctx, "coco:rate:"+key).Err()
}
