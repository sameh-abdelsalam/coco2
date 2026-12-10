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
	if Allowed("order.created", none) || Allowed("inbox.message", none) {
		t.Fatal("a member without the permission must not see orders or chats")
	}
	if !Allowed("notification.created", none) || !Allowed("reset", none) {
		t.Fatal("unlisted families and control events reach every member")
	}
	if !Allowed("order.created", func(p string) bool { return p == "orders.view" }) {
		t.Fatal("orders.view sees orders")
	}
}
