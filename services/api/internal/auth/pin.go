package auth

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

const (
	PINMaxAttempts = 5
	PINLockWindow  = 15 * time.Minute
)

var (
	ErrPINNotSet = errors.New("لم يُعيَّن الرقم السري للمالك بعد.")
	ErrPINLocked = errors.New("تم إيقاف المحاولة مؤقتًا بعد 5 محاولات خاطئة. حاول مرة أخرى بعد 15 دقيقة.")
	ErrPINWrong  = errors.New("الرقم السري غير صحيح.")
	// ErrPINRequired: an employee asked for a step that needs the owner's approval without a PIN.
	ErrPINRequired = errors.New("هذه الخطوة تحتاج الرقم السري للمالك.")
)

// PinLockStore tracks failed owner PIN attempts and lockout expiry.
type PinLockStore interface {
	IsLocked(ctx context.Context, key string) (bool, error)
	RecordFailure(ctx context.Context, key string, maxAttempts int, lockWindow time.Duration) (locked bool, remaining int, err error)
	Reset(ctx context.Context, key string) error
}

// RedisPinLockStore stores PIN attempt counters in Redis.
type RedisPinLockStore struct {
	rdb *redis.Client
}

func NewRedisPinLockStore(rdb *redis.Client) *RedisPinLockStore {
	return &RedisPinLockStore{rdb: rdb}
}

func (s *RedisPinLockStore) IsLocked(ctx context.Context, key string) (bool, error) {
	n, err := s.rdb.Get(ctx, key).Int()
	if errors.Is(err, redis.Nil) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return n >= PINMaxAttempts, nil
}

func (s *RedisPinLockStore) RecordFailure(ctx context.Context, key string, maxAttempts int, lockWindow time.Duration) (bool, int, error) {
	n, err := s.rdb.Incr(ctx, key).Result()
	if err != nil {
		return false, 0, err
	}
	if n == 1 || int(n) >= maxAttempts {
		_ = s.rdb.Expire(ctx, key, lockWindow).Err()
	}
	if int(n) >= maxAttempts {
		return true, 0, nil
	}
	return false, maxAttempts - int(n), nil
}

func (s *RedisPinLockStore) Reset(ctx context.Context, key string) error {
	return s.rdb.Del(ctx, key).Err()
}

// PINGate enforces owner PIN verification with 5-attempt / 15-minute lockout.
type PINGate struct {
	locks PinLockStore
}

func NewPINGate(locks PinLockStore) *PINGate {
	return &PINGate{locks: locks}
}

// Verify checks the plaintext PIN against pinHash for (tenantID, userID).
func (g *PINGate) Verify(ctx context.Context, tenantID, userID, pinHash, plainPIN string) error {
	if pinHash == "" {
		return ErrPINNotSet
	}
	key := fmt.Sprintf("koko:pin_lock:%s:%s", tenantID, userID)
	locked, err := g.locks.IsLocked(ctx, key)
	if err != nil {
		return err
	}
	if locked {
		return ErrPINLocked
	}
	if VerifySecret(pinHash, plainPIN) {
		_ = g.locks.Reset(ctx, key)
		return nil
	}
	nowLocked, _, err := g.locks.RecordFailure(ctx, key, PINMaxAttempts, PINLockWindow)
	if err != nil {
		return err
	}
	if nowLocked {
		return ErrPINLocked
	}
	return ErrPINWrong
}
