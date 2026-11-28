package customers

import "testing"

func TestIsEgyptMobileAndDeliveryRate(t *testing.T) {
	cases := []struct {
		phone string
		want  bool
	}{
		{"01012345678", true},
		{"01112345678", true},
		{"01212345678", true},
		{"01512345678", true},
		{"010 1234-5678", true},
		{"٠١٠١٢٣٤٥٦٧٨", true},
		{"+201012345678", false},
		{"01312345678", false},
		{"0101234567", false},
	}
	for _, tc := range cases {
		if got := IsEgyptMobile(tc.phone); got != tc.want {
			t.Errorf("IsEgyptMobile(%q) = %v, want %v", tc.phone, got, tc.want)
		}
	}

	if got := DeliveryRateOf(Customer{}); got != 100 {
		t.Fatalf("empty history rate = %d, want 100", got)
	}
	if got := DeliveryRateOf(Customer{DeliveredOrders: 9, RefusedOrders: 1}); got != 90 {
		t.Fatalf("9/10 rate = %d, want 90", got)
	}
}

func TestIsBlocked(t *testing.T) {
	cases := []struct {
		c    Customer
		auto int
		want bool
	}{
		{Customer{}, 0, false},
		{Customer{Blocked: true}, 0, true},
		{Customer{RefusedOrders: 3}, 0, false},
		{Customer{RefusedOrders: 2}, 3, false},
		{Customer{RefusedOrders: 3}, 3, true},
	}
	for i, tc := range cases {
		if got := IsBlocked(tc.c, tc.auto); got != tc.want {
			t.Errorf("case %d: IsBlocked = %v, want %v", i, got, tc.want)
		}
	}
}
