package msglinks

import "testing"

func TestAddress(t *testing.T) {
	cases := []struct{ kind, ref, domain, want string }{
		{Store, "", "", "https://cocoorders.com/store/noor/"},
		{Store, "", "noor.com", "https://noor.com/"},
		{Cart, "abc", "", "https://cocoorders.com/store/noor/?cart=abc"},
		{Track, "OR-1", "noor.com", "https://noor.com/order-success/OR-1"},
		{Pay, "7KQ2M9XD", "noor.com", "https://cocoorders.com/pay/7KQ2M9XD"},
	}
	for _, c := range cases {
		if got := Address(c.kind, c.ref, "noor", c.domain, "cocoorders.com", "https://cocoorders.com/pay/"); got != c.want {
			t.Fatalf("%s: %s, want %s", c.kind, got, c.want)
		}
	}
}
