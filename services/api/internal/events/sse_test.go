package events

import "testing"

func TestAfterComparesStreamIDs(t *testing.T) {
	cases := []struct {
		a, b string
		want bool
	}{
		{"2-0", "", true},
		{"10-0", "9-5", true}, // numbers, not text: "10" sorts before "9" as text
		{"9-6", "9-5", true},
		{"9-5", "9-5", false},
		{"9-4", "9-5", false},
	}
	for _, c := range cases {
		if got := after(c.a, c.b); got != c.want {
			t.Errorf("after(%q, %q) = %v, want %v", c.a, c.b, got, c.want)
		}
	}
}

func TestEventNameAndPermissions(t *testing.T) {
	if n := eventName(`{"event":"order.updated","timestamp":"x","data":{"event":"no"}}`); n != "order.updated" {
		t.Fatalf("eventName = %q", n)
	}
	none := func(string) bool { return false }
	if Allowed("order.created", "", none) || Allowed("inbox.message", "", none) {
		t.Fatal("a member without the permission must not see orders or chats")
	}
	if !Allowed("reset", "", none) {
		t.Fatal("control events reach every member")
	}
	orders := func(p string) bool { return p == "orders.view" }
	// Area events from the dashboard's own saves follow the same permissions.
	if !Allowed("orders.changed", "", orders) || Allowed("customers.changed", "", orders) || Allowed("subscription.changed", "", orders) {
		t.Error("area events must follow the member's permissions")
	}
	if !Allowed("order.created", "", orders) {
		t.Fatal("orders.view sees orders")
	}
	// A notification follows its kind: orders.view sees an order notice, not a chat or billing one.
	notice := func(kind string) string {
		return `{"event":"notification.created","data":{"id":1,"kind":"` + kind + `","title":"x"}}`
	}
	if !Allowed("notification.created", notice("store_order"), orders) {
		t.Fatal("an order notice must reach orders.view")
	}
	if Allowed("notification.created", notice("message"), orders) || Allowed("notification.created", notice("billing"), orders) ||
		Allowed("notification.created", notice("new_kind"), orders) {
		t.Fatal("chat, billing and unknown notices are not for orders.view")
	}
	if !Allowed("notification.created", notice("billing"), func(string) bool { return true }) {
		t.Fatal("the owner sees every notice")
	}
}

func TestFutureID(t *testing.T) {
	if !futureID("9999999999999-0", "1700000000000-18446744073709551615") {
		t.Fatal("an id ahead of the clock is future")
	}
	if futureID("1700000000000-5", "1700000000000-18446744073709551615") || futureID("1-0", "") {
		t.Fatal("a real id is not future")
	}
}

// A family nobody listed is the owner's only: a new area must not reach every member by
// accident, while the open families still do.
func TestAllowedUnknownFamilyIsOwnerOnly(t *testing.T) {
	none := func(string) bool { return false }
	if Allowed("newarea.changed", "", none) || Allowed("wa-log.changed", "", none) || Allowed("stock.changed", "", none) {
		t.Fatal("an unlisted or owner area reached a member without permission")
	}
	if !Allowed("store.status", "", none) || !Allowed("notifications.changed", "", none) {
		t.Fatal("open families must reach every member")
	}
}
