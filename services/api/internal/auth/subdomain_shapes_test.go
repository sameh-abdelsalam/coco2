package auth

import "testing"

func TestCleanHostAndSubdomainShapes(t *testing.T) {
	for in, want := range map[string]string{
		"Sam.CocoOrders.com.":     "sam.cocoorders.com",
		" sam.cocoorders.com:443": "sam.cocoorders.com",
		"sam.cocoorders.com":      "sam.cocoorders.com",
		"[::1]:80":                "[::1]:80", // IPv6 is left alone, it is never a store host
		"":                        "",
	} {
		if got := CleanHost(in); got != want {
			t.Errorf("CleanHost(%q) = %q, want %q", in, got, want)
		}
	}
	for host, want := range map[string]string{
		"sam.cocoorders.com.":        "sam",
		"SAM.cocoorders.com:8443":    "sam",
		"api.cocoorders.com":         "",
		"store.cocoorders.com":       "",
		"pay.cocoorders.com":         "",
		"a.cocoorders.com":           "", // too short for a store link name
		"-sam.cocoorders.com":        "",
		"sam-.cocoorders.com":        "",
		"sam..cocoorders.com":        "",
		"sam.cocoorders.com.evil":    "",
		"xn--mgbh0fb.cocoorders.com": "xn--mgbh0fb",
	} {
		got, ok := SubdomainSlug(host, "cocoorders.com")
		if got != want || ok != (want != "") {
			t.Errorf("%s: got %q %v, want %q", host, got, ok, want)
		}
	}
}
