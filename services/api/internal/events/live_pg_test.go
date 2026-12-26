package events_test

import (
	"context"
	"errors"
	"log/slog"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/testdb"
)

func testRedis(t *testing.T) *redis.Client {
	t.Helper()
	u := os.Getenv("TEST_REDIS_URL")
	if u == "" {
		t.Skip("TEST_REDIS_URL is not set: skipping a test that needs Redis")
	}
	o, err := redis.ParseURL(u)
	if err != nil {
		t.Fatal(err)
	}
	c := redis.NewClient(o)
	t.Cleanup(func() { _ = c.Close() })
	events.Use(c)
	t.Cleanup(func() { events.Use(nil) })
	return c
}

// stream opens one dashboard stream for d, with Last-Event-ID lastID, and returns what it got.
func stream(hub *events.Hub, tid, user, lastID string, can func(string, string) bool, d time.Duration) string {
	ctx, cancel := context.WithTimeout(context.Background(), d)
	defer cancel()
	req := httptest.NewRequest("GET", "/api/v1/events", nil).WithContext(ctx)
	if lastID != "" {
		req.Header.Set("Last-Event-ID", lastID)
	}
	rec := httptest.NewRecorder()
	hub.ServeSSE(tid, user, can, rec, req)
	return rec.Body.String()
}

var idLine = regexp.MustCompile(`(?m)^id: (\S+)$`)

func all(string, string) bool { return true }

// A committed order reaches the store's dashboard after the commit; a rolled-back change never;
// a dashboard that reconnects gets what it missed; a member without the permission gets no orders.
func TestOrderEventsReachTheDashboard(t *testing.T) {
	pool := testdb.Open(t)
	rdb := testRedis(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر", "ev-"+suffix, "المالك", "", "ev-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID.String()
	hub := events.NewHub(rdb)
	go hub.Run(ctx, slog.Default())

	got := make(chan string)
	go func() { got <- stream(hub, tid, "owner", "", all, 1500*time.Millisecond) }()
	time.Sleep(300 * time.Millisecond) // subscribed

	rollback := errors.New("rollback")
	_ = db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
		_ = events.Notify(ctx, tx, u.TenantID, "order.updated", map[string]string{"orderNumber": "#ROLLED-BACK"})
		return rollback
	})
	o, err := orders.NewStore(pool).Create(ctx, u.TenantID, orders.CreateRequest{
		CustomerName: "عميل", CustomerPhone: "01012345678", CustomerGovernorate: "القاهرة", CustomerAddress: "الدقي",
		Items: []orders.OrderItem{{Name: "قلم", Quantity: 1, UnitPrice: 1000}}, Total: 1000, Carrier: "bosta", PaymentPlan: "cod",
	}, "المالك")
	if err != nil {
		t.Fatal(err)
	}
	body := <-got
	if !strings.Contains(body, `"event":"order.created"`) || !strings.Contains(body, o.OrderNumber) {
		t.Fatalf("created order not streamed: %s", body)
	}
	if strings.Contains(body, "#ROLLED-BACK") {
		t.Fatal("a rolled-back change must not be streamed")
	}
	ids := idLine.FindAllStringSubmatch(body, -1)
	if len(ids) == 0 {
		t.Fatalf("events carry no id: %s", body)
	}
	last := ids[len(ids)-1][1]

	// A customer's order page hears about its own order only, and only that it changed.
	guest := func(orderID string) string {
		c, stop := context.WithTimeout(ctx, 300*time.Millisecond)
		defer stop()
		rec := httptest.NewRecorder()
		hub.ServeGuest(tid, orderID, rec, httptest.NewRequest("GET", "/live?since="+ids[0][1], nil).WithContext(c))
		return rec.Body.String()
	}
	if b := guest(o.ID); !strings.Contains(b, `{"event":"changed"}`) || strings.Contains(b, o.OrderNumber) {
		t.Fatalf("the order's page got: %s", b)
	}
	if b := guest(uuid.NewString()); strings.Contains(b, "changed") {
		t.Fatalf("another order's page got: %s", b)
	}

	// Two changes while the dashboard is away: it gets exactly those on reconnect.
	for _, n := range []string{"#MISSED-1", "#MISSED-2"} {
		if err := db.WithTenantTx(ctx, pool, u.TenantID, func(tx pgx.Tx) error {
			return events.Notify(ctx, tx, u.TenantID, "order.updated", map[string]string{"orderNumber": n})
		}); err != nil {
			t.Fatal(err)
		}
	}
	back := stream(hub, tid, "owner", last, all, 300*time.Millisecond)
	if !strings.Contains(back, "#MISSED-1") || !strings.Contains(back, "#MISSED-2") || strings.Contains(back, o.OrderNumber) {
		t.Fatalf("catch-up wrong: %s", back)
	}

	// An id the stream does not hold: the dashboard is told to read its page again.
	if r := stream(hub, tid, "owner", "1-0", all, 300*time.Millisecond); !strings.Contains(r, `"event":"reset"`) {
		t.Fatalf("expected reset, got %s", r)
	}

	// No orders.view: the catch-up holds no order.
	none := func(e, b string) bool { return events.Allowed(e, b, func(string) bool { return false }) }
	if r := stream(hub, tid, "member", last, none, 300*time.Millisecond); strings.Contains(r, "#MISSED") {
		t.Fatalf("a member without orders.view got orders: %s", r)
	}
}

// One user holds at most MaxPerUser streams on a server.
func TestStreamsPerUserAreCapped(t *testing.T) {
	rdb := testRedis(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	hub := events.NewHub(rdb)
	go hub.Run(ctx, slog.Default())
	tid := uuid.NewString()
	for range events.MaxPerUser {
		go stream(hub, tid, "u", "", all, time.Second)
	}
	time.Sleep(200 * time.Millisecond)
	rec := httptest.NewRecorder()
	hub.ServeSSE(tid, "u", all, rec, httptest.NewRequest("GET", "/api/v1/events", nil))
	if rec.Code != 429 || rec.Header().Get("Retry-After") == "" {
		t.Fatalf("expected 429 with Retry-After, got %d", rec.Code)
	}
}

// A quiet store (no stream in Redis) still gives the dashboard an id, so coming back later is no
// reset (no reading everything again), and a change made meanwhile is replayed.
func TestQuietStoreReconnectsWithoutReset(t *testing.T) {
	rdb := testRedis(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	tid := uuid.New()
	hub := events.NewHub(rdb)
	go hub.Run(ctx, slog.Default())

	hello := stream(hub, tid.String(), "owner", "", all, 300*time.Millisecond)
	ids := idLine.FindAllStringSubmatch(hello, -1)
	if !strings.Contains(hello, `"event":"hello"`) || len(ids) == 0 {
		t.Fatalf("a quiet store must still say hello with an id: %s", hello)
	}
	last := ids[0][1]
	if r := stream(hub, tid.String(), "owner", last, all, 300*time.Millisecond); strings.Contains(r, `"event":"reset"`) {
		t.Fatalf("nothing changed, yet reset: %s", r)
	}
	events.Publish(tid, "products.changed", nil)
	if r := stream(hub, tid.String(), "owner", last, all, 300*time.Millisecond); !strings.Contains(r, "products.changed") || strings.Contains(r, `"event":"reset"`) {
		t.Fatalf("the change after the hello id must be replayed: %s", r)
	}
}

// A store status change ends the open stream; the dashboard comes back with the id it had before
// it, gets the change once with its own id, and stays live (it never loops on the same event).
func TestReconnectAfterStoreStatusStaysLive(t *testing.T) {
	rdb := testRedis(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	tid := uuid.New()
	hub := events.NewHub(rdb)
	go hub.Run(ctx, slog.Default())
	hello := idLine.FindAllStringSubmatch(stream(hub, tid.String(), "owner", "", all, 300*time.Millisecond), -1)
	if len(hello) == 0 {
		t.Fatal("no hello id")
	}
	events.Publish(tid, events.StoreStatus, nil)
	got := make(chan string)
	go func() { got <- stream(hub, tid.String(), "owner", hello[0][1], all, 900*time.Millisecond) }()
	time.Sleep(300 * time.Millisecond)
	events.Publish(tid, "products.changed", nil)
	if r := <-got; !strings.Contains(r, events.StoreStatus) || !strings.Contains(r, "products.changed") {
		t.Fatalf("the stream ended on a replayed store status: %s", r)
	}
}

// The platform panel's stream gets the store changes it shows, as its own areas.
func TestPlatformStreamGetsStoreChanges(t *testing.T) {
	rdb := testRedis(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	hub := events.NewHub(rdb)
	go hub.Run(ctx, slog.Default())
	got := make(chan string)
	go func() { got <- stream(hub, events.Platform.String(), "admin", "", all, 1200*time.Millisecond) }()
	time.Sleep(300 * time.Millisecond) // subscribed
	tid := uuid.New()
	events.Publish(tid, "subscription.changed", nil)
	events.Publish(tid, events.StoreStatus, nil)
	events.Publish(tid, "products.changed", nil)
	body := <-got
	if !strings.Contains(body, "payments.changed") || !strings.Contains(body, "stores.changed") || strings.Contains(body, "products.changed") {
		t.Fatalf("platform stream wrong: %s", body)
	}
}

// A stopping server ends its open streams at once (their dashboards reconnect to the other copy).
func TestStreamsEndWhenTheServerStops(t *testing.T) {
	rdb := testRedis(t)
	ctx, stop := context.WithCancel(context.Background())
	hub := events.NewHub(rdb)
	go hub.Run(ctx, slog.Default())
	ended := make(chan struct{})
	go func() { stream(hub, uuid.NewString(), "u", "", all, 10*time.Second); close(ended) }()
	time.Sleep(200 * time.Millisecond)
	stop()
	select {
	case <-ended:
	case <-time.After(2 * time.Second):
		t.Fatal("the stream stayed open after the server stopped")
	}
}

// A wake reaches the worker only after its transaction commits, and never for a rolled-back one.
func TestWakeFollowsTheCommit(t *testing.T) {
	pool := testdb.Open(t)
	testRedis(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	wakes := events.Wakes(ctx, events.WakeWADeliver)
	time.Sleep(200 * time.Millisecond) // subscribed
	quiet := func(when string) {
		t.Helper()
		select {
		case <-wakes[events.WakeWADeliver]:
			t.Fatalf("woken %s", when)
		case <-time.After(200 * time.Millisecond):
		}
	}
	_ = db.WithTenantTx(ctx, pool, uuid.New(), func(tx pgx.Tx) error {
		events.Wake(tx, events.WakeWADeliver)
		return errors.New("rollback")
	})
	quiet("by a rolled-back change")
	if err := db.WithTenantTx(ctx, pool, uuid.New(), func(tx pgx.Tx) error {
		events.Wake(tx, events.WakeWADeliver)
		quiet("before the commit")
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	select {
	case <-wakes[events.WakeWADeliver]:
	case <-time.After(2 * time.Second):
		t.Fatal("a committed change did not wake the worker")
	}
}

// A sent message or ad event leaves the store's kept catalog alone; a product change does not.
func TestVersionGrowsOnlyForTheStore(t *testing.T) {
	testRedis(t)
	tid := uuid.New()
	version := func() string {
		v, ok := events.StoreVersion(context.Background(), tid.String())
		if !ok {
			t.Fatal("no version")
		}
		return v
	}
	events.Publish(tid, "ads.changed", nil)
	if v := version(); v != "0" {
		t.Fatalf("after an ad event = %s", v)
	}
	events.Publish(tid, "products.changed", nil)
	if v := version(); v != "1" {
		t.Fatalf("after a product change = %s", v)
	}
	// An order is news for the reports, not for the store's kept products.
	events.Publish(tid, "order.created", nil)
	if v := version(); v != "2" {
		t.Fatalf("after an order = %s", v)
	}
	if v, ok := events.CatalogVersion(context.Background(), tid.String()); !ok || v != "1" {
		t.Fatalf("products version after an order = %s %v, want 1", v, ok)
	}
}
