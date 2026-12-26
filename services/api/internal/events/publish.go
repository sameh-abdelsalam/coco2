// Package events is the live stream of the dashboard (GET /api/v1/events): every change appears
// without a reload. A change is written to the store's Redis stream after its transaction commits
// (so a rolled-back change is never announced) and published to the API servers that have one of
// the store's dashboards connected; the stream keeps about a day, so a dashboard that reconnects
// gets what it missed (Last-Event-ID) instead of reading everything again.
package events

import (
	"context"
	"encoding/json"
	"log/slog"
	"sync"
	"sync/atomic"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"
)

// Event is one message to a store's dashboards.
type Event struct {
	Event     string `json:"event"` // order.created | order.updated | ... | reset
	Timestamp string `json:"timestamp"`
	Data      any    `json:"data,omitempty"`
}

const (
	// keep is about how many changes a store's stream holds (trimmed roughly, which is cheap).
	keep = 2000
	// ttl drops the stream of a store that has been quiet for a day.
	ttl = 24 * time.Hour
	// publishWait bounds what a save can wait for Redis; the save never fails because of it.
	publishWait = 300 * time.Millisecond
)

// key is the store's stream and its publish channel; the braces keep both on one Redis Cluster slot.
func key(tid string) string { return "ev:{" + tid + "}" }

// versionKey counts the store's changes (StoreVersion); same slot as its stream.
func versionKey(tid string) string { return "sfv:{" + tid + "}" }

// catalogKey counts only the changes a store page can show (CatalogVersion).
func catalogKey(tid string) string { return "sfc:{" + tid + "}" }

// addScript appends to the stream, publishes "<id> <json>" and grows the store's version, in one
// atomic step.
var addScript = redis.NewScript(`
local id = redis.call('XADD', KEYS[1], 'MAXLEN', '~', ARGV[1], '*', 'd', ARGV[2])
redis.call('PEXPIRE', KEYS[1], ARGV[3])
redis.call('PUBLISH', KEYS[1], id .. ' ' .. ARGV[2])
if ARGV[5] == '1' then
  redis.call('INCR', KEYS[2])
  redis.call('PEXPIRE', KEYS[2], ARGV[4])
end
if ARGV[6] == '1' then
  redis.call('INCR', KEYS[3])
  redis.call('PEXPIRE', KEYS[3], ARGV[4])
end
return id`)

// offStore are frequent changes that no store page and no kept report shows: they leave both versions,
// so nothing is read again for each message or ad event sent.
var offStore = map[string]bool{
	"ads.changed": true, "webhooks.changed": true, "wa-log.changed": true, "inbox.message": true, "inbox.read": true,
	"notification.created": true, "notifications.changed": true,
}

// offCatalog are the changes of a selling store that leave its products and settings as they were
// (crowd test 2026-12-26: every order made the whole catalog be read again, 21,000 times in 16
// minutes). A product that runs out, comes back or reaches its last pieces says so itself:
// products.changed, catalog/stock_log.go.
var offCatalog = map[string]bool{
	"order.created": true, "order.updated": true, "order.deleted": true, "orders.changed": true,
	"carts.changed": true, "customers.changed": true, "collections.changed": true, "refused-checkouts.changed": true,
}

// versionTTL outlives any copy kept by the store's servers (storefront keepMax).
const versionTTL = 7 * 24 * time.Hour

// StoreVersion is how many changes the store had (a dashboard write, an order step, the
// worker; not offStore): a report is kept while it is unchanged (live cache, 2026-12-14). ok is false when Redis cannot say; the caller then keeps its copy for a short time.
func StoreVersion(ctx context.Context, tid string) (version string, ok bool) {
	return readVersion(ctx, versionKey(tid))
}

// CatalogVersion is the same without the changes of orders (offCatalog): the storefront keeps its
// public catalog and settings while it is unchanged.
func CatalogVersion(ctx context.Context, tid string) (version string, ok bool) {
	return readVersion(ctx, catalogKey(tid))
}

func readVersion(ctx context.Context, key string) (version string, ok bool) {
	if rdb == nil || time.Now().UnixMilli() < downUntil.Load() {
		return "", false
	}
	ctx, cancel := context.WithTimeout(ctx, versionWait)
	defer cancel()
	v, err := rdb.Get(ctx, key).Result()
	if err == redis.Nil {
		return "0", true
	}
	if err != nil {
		return "", false
	}
	return v, true
}

// versionWait bounds the version read of a store page; past it the page uses its short-time copy.
const versionWait = 100 * time.Millisecond

var rdb *redis.Client

// Use sets the Redis client of this program (API and worker). Without it events are dropped,
// which is what tests that do not watch the stream want.
func Use(c *redis.Client) { rdb = c }

// afterCommitter is the transaction db.WithTenantTx hands out.
type afterCommitter interface{ AfterCommit(func()) }

// Notify announces an event of the caller's transaction; it goes out once the transaction commits.
// Keep data small (ids, labels, one line of text). It never fails the caller's save.
func Notify(ctx context.Context, tx pgx.Tx, tid uuid.UUID, event string, data any) error {
	b, err := json.Marshal(Event{Event: event, Timestamp: time.Now().UTC().Format(time.RFC3339), Data: data})
	if err != nil {
		return err
	}
	send := func() { publishFn(tid.String(), b) }
	if a, ok := tx.(afterCommitter); ok {
		a.AfterCommit(send)
		return nil
	}
	// A savepoint or a transaction opened outside db.WithTenantTx: announced now; at worst a
	// dashboard reads a record that did not change.
	slog.Warn("events: announced before commit", "event", event)
	send()
	return nil
}

// publishFn is publish; tests replace it.
var publishFn = publish

// downUntil (unix ms) skips publishing for a while after Redis failed, so an outage costs one
// wait, not one per event (a bulk step of 500 orders would wait 500 times).
var downUntil atomic.Int64

const downFor = 5 * time.Second

func publish(tid string, b []byte) {
	if rdb == nil {
		return
	}
	if time.Now().UnixMilli() < downUntil.Load() {
		missed(tid, b)
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), publishWait)
	defer cancel()
	grow, growCatalog := "1", "1"
	if name := eventName(string(b)); offStore[name] {
		grow, growCatalog = "0", "0"
	} else if offCatalog[name] {
		growCatalog = "0"
	}
	if err := addScript.Run(ctx, rdb, []string{key(tid), versionKey(tid), catalogKey(tid)}, keep, string(b), ttl.Milliseconds(), versionTTL.Milliseconds(), grow, growCatalog).Err(); err != nil {
		// The change is saved; the event goes out once Redis answers.
		slog.Error("events publish", "error", err)
		downUntil.Store(time.Now().Add(downFor).UnixMilli())
		missed(tid, b)
		return
	}
	if name, ok := toPlatform[eventName(string(b))]; ok && tid != Platform.String() {
		publish(Platform.String(), []byte(`{"event":"`+name+`"}`))
	}
}

// behind holds, for each store, the events Redis did not take: its pages stayed connected and would
// show the old data until the next change. They go out again, in order, once Redis answers.
var (
	behindMu    sync.Mutex
	behind      = map[string][][]byte{}
	behindTimer *time.Timer
)

// behindMax is how many events are held for one store; past it a reset (read everything again)
// stands for the rest. StoreStatus is always held: it ends the streams of a stopped store.
const behindMax = 20

func missed(tid string, b []byte) {
	behindMu.Lock()
	defer behindMu.Unlock()
	if len(behind) == 0 {
		behindTimer = time.AfterFunc(downFor, tellBehind)
	}
	held := behind[tid]
	if len(held) == behindMax {
		held = append(held, []byte(`{"event":"reset"}`))
	}
	if len(held) < behindMax || eventName(string(b)) == StoreStatus {
		held = append(held, b)
	}
	behind[tid] = held
}

// tellBehind sends them. One that fails again is held again, so it is tried until Redis answers.
func tellBehind() {
	behindMu.Lock()
	all := behind
	behind = map[string][][]byte{}
	behindMu.Unlock()
	for tid, held := range all {
		for _, b := range held {
			publish(tid, b)
		}
	}
}

// Platform is the stream of the platform panel (no store has the zero id).
var Platform = uuid.Nil

// toPlatform names the store events the platform panel follows and the area its stream gets for
// them (never StoreStatus itself: on a stream it ends the stream).
var toPlatform = map[string]string{
	"subscription.changed":    "payments.changed",
	"design-requests.changed": "design-requests.changed",
	StoreStatus:               "stores.changed",
}

// Publish announces an event that is already saved (outside a transaction: after a write
// answered, or work the worker finished). It never fails the caller.
func Publish(tid uuid.UUID, event string, data any) {
	b, err := json.Marshal(Event{Event: event, Timestamp: time.Now().UTC().Format(time.RFC3339), Data: data})
	if err == nil {
		publishFn(tid.String(), b)
	}
}
