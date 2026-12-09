package whatsapp

import (
	"context"
	"encoding/json"
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
)

// An event some worker read but never acknowledged (it died between the read and the ack) must be
// claimed back and applied: XReadGroup with ">" never shows it again, and without the claim pass
// a store that missed its "connected" event would never deliver a message again.
func TestReadEventsRecoversUnacknowledgedEvents(t *testing.T) {
	pool := testdb.Open(t)
	redisURL := os.Getenv("TEST_REDIS_URL")
	if redisURL == "" {
		t.Skip("TEST_REDIS_URL is not set: skipping a test that needs Redis")
	}
	ropts, err := redis.ParseURL(redisURL)
	if err != nil {
		t.Fatal(err)
	}
	rdb := redis.NewClient(ropts)
	defer func() { _ = rdb.Close() }()
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "wa-"+suffix, "المالك", "", "wa-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID

	// A clean stream and group for this test (nothing else uses them).
	_ = rdb.Del(ctx, Stream).Err()
	_ = rdb.XGroupDestroy(ctx, Stream, group).Err()

	// CoCo Done publishes the link success exactly as the real service does.
	data, err := json.Marshal(Event{Type: "connected", Tenant: tid.String()})
	if err != nil {
		t.Fatal(err)
	}
	if err := rdb.XAdd(ctx, &redis.XAddArgs{Stream: Stream, Values: map[string]any{"type": "connected", "tenant": tid.String(), "data": string(data)}}).Err(); err != nil {
		t.Fatal(err)
	}
	// A worker reads the event and dies before applying or acknowledging it.
	if err := rdb.XGroupCreateMkStream(ctx, Stream, group, "0").Err(); err != nil {
		t.Fatal(err)
	}
	if _, err := rdb.XReadGroup(ctx, &redis.XReadGroupArgs{Group: group, Consumer: "gone",
		Streams: []string{Stream, ">"}, Count: 1}).Result(); err != nil {
		t.Fatal(err)
	}

	runCtx, stop := context.WithCancel(ctx)
	w := NewWorker(pool, rdb, nil, orders.NewStore(pool), slog.Default())
	w.claimIdle = 50 * time.Millisecond
	done := make(chan struct{})
	go func() {
		defer close(done)
		w.ReadEvents(runCtx, "worker-test")
	}()
	defer func() {
		stop()
		select {
		case <-done:
		case <-time.After(6 * time.Second):
		}
	}()

	deadline := time.Now().Add(10 * time.Second)
	for {
		var state string
		_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT state FROM whatsapp_links WHERE tenant_id = $1`, tid).Scan(&state)
		})
		if state == "connected" {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("the unacknowledged event was never applied")
		}
		time.Sleep(20 * time.Millisecond)
	}
	// The acknowledgement follows the apply; both must have happened.
	for {
		pending, err := rdb.XPending(ctx, Stream, group).Result()
		if (err == nil || err == redis.Nil) && pending.Count == 0 {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("the recovered event was not acknowledged: %d pending", pending.Count)
		}
		time.Sleep(20 * time.Millisecond)
	}
}
