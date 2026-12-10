package metachannels

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestValidateOwn(t *testing.T) {
	ok := []struct{ key, body string }{
		{"order_shipped", "أهلًا {name}، طلبك {order} اتشحن مع {carrier}."},
		{"order_confirm", "أهلًا {name}، طلبك {order}:\n{items}\nالإجمالي {total}، أكّد من تحت."},
	}
	for _, c := range ok {
		if msg := ValidateOwn(c.key, c.body); msg != "" {
			t.Errorf("%s refused: %s", c.key, msg)
		}
	}
	bad := []struct{ key, body string }{
		{"nope", "نص"},
		{"order_shipped", "  "},
		{"order_shipped", "طلبك {total} اتشحن"},             // not a value of this message
		{"order_shipped", "{name} طلبك اتشحن"},              // starts with a value
		{"order_shipped", "طلبك اتشحن يا {name}"},           // ends with a value
		{"order_confirm", "طلبك {order} وصل، أكّد من تحت."}, // no product lines
		{"order_confirm", "طلبك:\n{items}\n{items}\nأكّد."},
		{"order_shipped", "سطر\n\n\nسطر"},
		{"order_shipped", "طلبك {{1}} اتشحن"},
		{"order_shipped", strings.Repeat("ا", ownMaxRunes+1)},
	}
	for _, c := range bad {
		if ValidateOwn(c.key, c.body) == "" {
			t.Errorf("%s accepted: %q", c.key, c.body)
		}
	}
}

func TestOwnCopies(t *testing.T) {
	cs := ownCopies("order_confirm", "أهلًا {name}:\n{items}\nالإجمالي {total} تمام.", 3)
	if len(cs) != 1 || cs[0].Name != "coco_m_order_confirm_v3" || cs[0].Category != CatUtility || len(cs[0].Buttons) != 2 {
		t.Fatalf("copies: %d %+v", len(cs), cs)
	}
	if got := strings.Join(cs[0].Slots, ","); got != "name,items,total" || cs[0].Body != "أهلًا {{1}}:\n{{2}}\nالإجمالي {{3}} تمام." {
		t.Fatalf("slots %s body %q", got, cs[0].Body)
	}
	if !strings.HasPrefix(cs[0].Name, ownPrefix("order_confirm")) || strings.HasPrefix(cs[0].Name, ownPrefix("order_confirm_pay")) {
		t.Fatal("prefix")
	}
	one, ok := ownCopy("order_shipped", "طلبك {order} اتشحن تمام.", 1)
	if !ok || one.Name != "coco_m_order_shipped_v1" || one.Body != "طلبك {{1}} اتشحن تمام." {
		t.Fatalf("%+v", one)
	}
}

type countLimit map[string]int

func (c countLimit) Allow(_ context.Context, key string, limit int, _ time.Duration) (bool, int, time.Duration, error) {
	c[key]++
	return c[key] <= limit, 0, 0, nil
}

func TestOwnSaveLimit(t *testing.T) {
	h := (&Handler{}).WithLimiter(countLimit{})
	tid := uuid.New()
	for i := 0; i < ownSavesPerHour; i++ {
		if !h.ownSaveAllowed(context.Background(), tid) {
			t.Fatalf("save %d refused", i+1)
		}
	}
	if h.ownSaveAllowed(context.Background(), tid) {
		t.Fatal("save over the hourly limit allowed")
	}
	if !h.ownSaveAllowed(context.Background(), uuid.New()) {
		t.Fatal("another store refused")
	}
}
