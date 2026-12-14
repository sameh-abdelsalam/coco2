package auth

import "testing"

// A phone key reaches only what CoCo Pay uses.
func TestDeviceRoute(t *testing.T) {
	for _, c := range []struct {
		method, path string
		want         bool
	}{
		{"GET", "/api/v1/auth/me", true},
		{"GET", "/api/v1/admin/integrations", true},
		{"POST", "/api/v1/admin/transfers/incoming", true},
		{"PUT", "/api/v1/admin/pay-devices/me/health", true},
		{"DELETE", "/api/v1/admin/pay-devices/me", true},
		{"GET", "/api/v1/admin/transfers/incoming", false},
		{"GET", "/api/v1/admin/orders", false},
		{"PUT", "/api/v1/admin/integrations/vodafone_cash/settings", false},
		{"DELETE", "/api/v1/admin/pay-devices/another", false},
		{"POST", "/api/v1/auth/password/change", false},
		{"GET", "/api/v1/events", false},
	} {
		if got := deviceRoute(c.method, c.path); got != c.want {
			t.Errorf("%s %s = %v, want %v", c.method, c.path, got, c.want)
		}
	}
}
