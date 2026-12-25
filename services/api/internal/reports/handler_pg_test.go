package reports

import (
	"context"
	"net/http/httptest"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"

	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/testdb"
)

// A report asked twice is counted once, until the store changes; one that is not kept, each time.
func TestReportCountedOncePerChange(t *testing.T) {
	u := os.Getenv("TEST_REDIS_URL")
	if u == "" {
		t.Skip("TEST_REDIS_URL is not set: skipping a test that needs Redis")
	}
	o, err := redis.ParseURL(u)
	if err != nil {
		t.Fatal(err)
	}
	c := redis.NewClient(o)
	events.Use(c)
	t.Cleanup(func() { events.Use(nil); _ = c.Close() })
	h := NewHandler(NewStore(testdb.Open(t)))
	counted := 0
	ask := func(name string, keep bool) {
		w := httptest.NewRecorder()
		h.answer(w, httptest.NewRequest("GET", "/?from=2026-12-01&to=2026-12-02", nil), name, keep,
			func(context.Context, uuid.UUID, time.Time, time.Time) (any, error) { counted++; return counted, nil })
		if w.Code != 200 {
			t.Fatalf("status %d", w.Code)
		}
	}
	ask("a", true)
	ask("a", true)
	if counted != 1 {
		t.Fatalf("asked twice, counted %d", counted)
	}
	events.Publish(uuid.Nil, "orders.changed", nil)
	ask("a", true)
	if counted != 2 {
		t.Fatalf("after a change, counted %d", counted)
	}
	ask("b", false)
	ask("b", false)
	if counted != 4 {
		t.Fatalf("not kept, counted %d", counted)
	}
	// Asked by five together: one counts, the others take its answer.
	events.Publish(uuid.Nil, "orders.changed", nil)
	var all sync.WaitGroup
	var together atomic.Int32
	for range 5 {
		all.Go(func() {
			w := httptest.NewRecorder()
			h.answer(w, httptest.NewRequest("GET", "/?from=2026-12-01&to=2026-12-02", nil), "a", true,
				func(context.Context, uuid.UUID, time.Time, time.Time) (any, error) {
					time.Sleep(50 * time.Millisecond)
					return together.Add(1), nil
				})
			if w.Code != 200 {
				t.Errorf("status %d", w.Code)
			}
		})
	}
	all.Wait()
	if n := together.Load(); n != 1 {
		t.Fatalf("asked by five together, counted %d", n)
	}
	// A store that changes all the time, and a report that is not kept: those who waited share the
	// count that began after they asked.
	together.Store(0)
	for range 8 {
		all.Go(func() {
			events.Publish(uuid.Nil, "orders.changed", nil)
			w := httptest.NewRecorder()
			h.answer(w, httptest.NewRequest("GET", "/?from=2026-12-01&to=2026-12-02", nil), "b", false,
				func(context.Context, uuid.UUID, time.Time, time.Time) (any, error) {
					time.Sleep(200 * time.Millisecond)
					return together.Add(1), nil
				})
			if w.Code != 200 {
				t.Errorf("status %d", w.Code)
			}
		})
	}
	all.Wait()
	if n := together.Load(); n > 2 {
		t.Fatalf("eight together, counted %d", n)
	}
}
