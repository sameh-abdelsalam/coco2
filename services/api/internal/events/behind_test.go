package events

import (
	"context"
	"os"
	"slices"
	"testing"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

// Changes saved while Redis does not answer reach the store's pages after it: the same events, and
// past behindMax one reset for the rest.
func TestMissedEventsGoOutLater(t *testing.T) {
	u := os.Getenv("TEST_REDIS_URL")
	if u == "" {
		t.Skip("TEST_REDIS_URL is not set: skipping a test that needs Redis")
	}
	o, err := redis.ParseURL(u)
	if err != nil {
		t.Fatal(err)
	}
	up, down := redis.NewClient(o), redis.NewClient(&redis.Options{Addr: "127.0.0.1:1", MaxRetries: -1})
	t.Cleanup(func() { Use(nil); downUntil.Store(0); _ = up.Close(); _ = down.Close() })

	quiet, busy := uuid.New(), uuid.New()
	Use(down)
	Publish(quiet, "ads.changed", nil) // fails; the rest are skipped, as Redis just failed
	Publish(quiet, "products.changed", nil)
	for range behindMax + 5 {
		Publish(busy, "orders.changed", nil)
	}
	Publish(busy, "store.note", nil) // past the limit: the reset stands for it
	Publish(busy, StoreStatus, nil)
	behindTimer.Stop() // the test goes on by itself, not after downFor
	Use(up)
	downUntil.Store(0)
	tellBehind()

	names := func(tid uuid.UUID) (out []string) {
		xs, err := up.XRange(context.Background(), key(tid.String()), "-", "+").Result()
		if err != nil {
			t.Fatal(err)
		}
		for _, x := range xs {
			out = append(out, eventName(x.Values["d"].(string)))
		}
		return out
	}
	if got := names(quiet); !slices.Equal(got, []string{"ads.changed", "products.changed"}) {
		t.Fatalf("quiet store got %v", got)
	}
	if v, _ := StoreVersion(context.Background(), quiet.String()); v != "1" {
		t.Fatalf("version = %s, want 1: an ad event never grows it", v)
	}
	if got := names(busy); len(got) != behindMax+2 || got[behindMax] != "reset" || got[behindMax+1] != StoreStatus {
		t.Fatalf("busy store got %v", got)
	}
	if len(behind) != 0 {
		t.Fatalf("still behind: %v", behind)
	}
}
