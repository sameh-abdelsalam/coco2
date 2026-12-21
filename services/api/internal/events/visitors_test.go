package events

import (
	"slices"
	"strings"
	"testing"
)

// A customer's page hears only about what it shows, and never a detail of the store.
func TestGuestRooms(t *testing.T) {
	const id = "7D0F2C1E-0000-4000-8000-000000000001"
	for _, c := range []struct{ name, body, want string }{
		{"products.changed", `{"event":"products.changed"}`, catalogRoom},
		{"order.updated", `{"event":"order.updated","data":{"orderId":"` + id + `","customerName":"x"}}`, orderRoom(id)},
		{"orders.changed", `{"event":"orders.changed","data":{"id":"` + id + `"}}`, orderRoom(id)},
		{"orders.changed", `{"event":"orders.changed","data":{}}`, ""},
		{"inbox.message", `{"event":"inbox.message","data":{"id":"` + id + `"}}`, ""},
		{"customers.changed", `{"event":"customers.changed"}`, ""},
	} {
		if got := roomOf(c.name, c.body); got != c.want {
			t.Errorf("%s: %q, want %q", c.name, got, c.want)
		}
	}
	if b := guestBody(`{"event":"order.updated","data":{"customerName":"x"}}`); strings.Contains(b, "customerName") {
		t.Fatalf("a customer's page was told %s", b)
	}
	if b := guestBody(`{"event":"hello"}`); eventName(b) != "hello" {
		t.Fatalf("hello became %s", b)
	}

	h := &Hub{clients: map[string]map[string]map[*client]struct{}{}, users: map[string]int{}, last: map[string]string{}}
	seat := func(room string) *client { return &client{ch: make(chan message, 1), room: room} }
	dash, page, order := seat(""), seat(catalogRoom), seat(orderRoom(id))
	all := []*client{dash, page, order}
	for _, c := range all {
		if ok, _ := h.add("t", "u"+c.room, c); !ok {
			t.Fatal("refused")
		}
	}
	got := func() (heard []int) {
		for i, c := range all {
			select {
			case <-c.ch:
				heard = append(heard, i)
			default:
			}
		}
		return heard
	}
	for _, c := range []struct {
		name, body string
		want       []int
	}{
		{"products.changed", "", []int{0, 1}},
		{"order.updated", `{"data":{"orderId":"` + id + `"}}`, []int{0, 2}},
		{"inbox.message", "", []int{0}},
		{"reset", "", []int{0, 1, 2}},
	} {
		if h.deliver("t", message{id: "1-1", name: c.name, body: c.body}); !slices.Equal(got(), c.want) {
			// got drains the seats, so each case starts empty.
			t.Errorf("%s reached the wrong pages, want %v", c.name, c.want)
		}
	}
	for _, c := range all {
		h.remove("t", "u"+c.room, c)
	}
	if len(h.clients) != 0 || len(h.users) != 0 || h.total != 0 || h.guests != 0 {
		t.Fatalf("left behind: %v %v %d %d", h.clients, h.users, h.total, h.guests)
	}
}
