package auth

import "testing"

func TestSubdomainSlug(t *testing.T) {
	cases := map[string]string{
		"sam.cocoorders.com":       "sam",
		"Sam-Shop.CocoOrders.com":  "sam-shop",
		"cocoorders.com":           "",
		"www.cocoorders.com":       "",
		"dashboard.cocoorders.com": "",
		"staging.cocoorders.com":   "",
		"a.b.cocoorders.com":       "",
		"sam.example.com":          "",
		"evilcocoorders.com":       "",
	}
	for host, want := range cases {
		got, ok := SubdomainSlug(host, "cocoorders.com")
		if got != want || ok != (want != "") {
			t.Errorf("%s: got %q %v, want %q", host, got, ok, want)
		}
	}
	if _, ok := SubdomainSlug("sam.", ""); ok {
		t.Error("empty base must turn subdomains off")
	}
}
