package events

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"
)

// Jobs the worker runs as soon as there is something to do, not at its next look.
const (
	WakeMetaInbound = "meta-inbound" // a message from Meta was written
	WakeMetaSend    = "meta-send"    // a reply waits to go out
	WakeChatMedia   = "chat-media"   // a customer's picture, video or voice waits to be copied
	WakeWADeliver   = "wa-deliver"   // an order message waits to go out
	WakeWebhooks    = "webhooks"     // a webhook waits to go out
	WakeAds         = "ads"          // the merchant tests or retries ad events (visitors' events wait for the next look)
)

const wakeChannel = "coco:wake"

// Wake tells the workers that job has work, once tx commits (now when tx is nil or not from
// db.WithTenantTx). The row is already saved, so a wake that is lost only waits for the worker's
// next look (orders.SweepEvery); it never fails or slows the caller.
func Wake(tx pgx.Tx, job string) {
	send := func() {
		if rdb == nil || time.Now().UnixMilli() < downUntil.Load() {
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), publishWait)
		defer cancel()
		if err := rdb.Publish(ctx, wakeChannel, job).Err(); err != nil {
			downUntil.Store(time.Now().Add(downFor).UnixMilli())
		}
	}
	if a, ok := tx.(afterCommitter); ok {
		a.AfterCommit(send)
		return
	}
	send()
}

// Wakes returns one channel per job, signalled by Wake until ctx ends. Many wakes while the job
// runs count as one, so a burst costs one more run.
func Wakes(ctx context.Context, jobs ...string) map[string]chan struct{} {
	out := make(map[string]chan struct{}, len(jobs))
	for _, j := range jobs {
		out[j] = make(chan struct{}, 1)
	}
	if rdb == nil {
		return out
	}
	ps := rdb.Subscribe(ctx, wakeChannel)
	go func() {
		defer func() { _ = ps.Close() }()
		ch := ps.Channel(redis.WithChannelHealthCheckInterval(30 * time.Second))
		for {
			select {
			case <-ctx.Done():
				return
			case m, open := <-ch:
				if !open {
					return
				}
				select {
				case out[m.Payload] <- struct{}{}:
				default: // already signalled, or a job of a newer release (a nil channel never sends)
				}
			}
		}
	}()
	return out
}
