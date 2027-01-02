package auth

import (
	"slices"
	"testing"
)

func TestRequiredPermissions(t *testing.T) {
	cases := []struct {
		method, path string
		want         []string
		listed       bool
	}{
		{"GET", "/api/v1/admin/orders", []string{"orders.view"}, true},
		{"POST", "/api/v1/admin/orders", []string{"orders.edit"}, true},
		{"POST", "/api/v1/admin/orders/o1/actions/confirm", []string{"orders.confirm"}, true},
		{"POST", "/api/v1/admin/orders/o1/actions/ship", []string{"orders.fulfil"}, true},
		{"POST", "/api/v1/admin/orders/o1/resend", []string{"orders.edit", "orders.fulfil"}, true},
		{"POST", "/api/v1/admin/orders/o1/actions/confirm_transfer", []string{"money.transfers"}, true},
		{"GET", "/api/v1/admin/products", []string{"catalog.view", "catalog.manage", "orders.edit"}, true},
		{"PUT", "/api/v1/admin/products/p1", []string{"catalog.manage"}, true},
		{"DELETE", "/api/v1/admin/customers/c1", []string{"customers.manage"}, true},
		{"POST", "/api/v1/admin/returns/r1/receive", []string{"returns.manage"}, true},
		{"GET", "/api/v1/admin/settings", []string{}, true},
		{"GET", "/api/v1/admin/orders/o1/pay-link", []string{"orders.view"}, true},
		{"GET", "/api/v1/admin/team/members", nil, false},
		{"PUT", "/api/v1/admin/ads/spend", []string{"ads.manage"}, true},
		{"POST", "/api/v1/admin/some-new-route", nil, false},
	}
	for _, c := range cases {
		if got, listed := RequiredPermissions(c.method, c.path); !slices.Equal(got, c.want) || listed != c.listed {
			t.Errorf("%s %s: %v %v, want %v %v", c.method, c.path, got, listed, c.want, c.listed)
		}
	}
}

// Every permission a role or the defaults name exists, so a switch is never missing.
func TestRolesUseKnownPermissions(t *testing.T) {
	for _, r := range Roles {
		if got := ValidPermissions(r.Permissions); len(got) != len(r.Permissions) {
			t.Errorf("role %s has unknown permissions: %v", r.Key, r.Permissions)
		}
	}
	// The supervisor's line says "everything except the settings": a new permission joins it too.
	for _, p := range Permissions {
		sup := Roles[len(Roles)-1]
		if p.Key != "settings.manage" && !slices.Contains(sup.Permissions, p.Key) {
			t.Errorf("%s misses %s", sup.Key, p.Key)
		}
	}
	if got := ValidPermissions(DefaultMemberPermissions); len(got) != len(DefaultMemberPermissions) {
		t.Errorf("defaults have unknown permissions")
	}
	if got := ValidPermissions([]string{"orders.confirm", "nope"}); !slices.Equal(got, []string{"orders.view", "orders.confirm"}) {
		t.Errorf("confirming an order without seeing it: %v", got)
	}
	if got := ValidPermissions([]string{"catalog.view"}); !slices.Equal(got, []string{"catalog.view"}) {
		t.Errorf("the catalog alone: %v", got)
	}
}

// Only the exact routes named stay open after the subscription ends: a nested route that
// merely ends with the same words does not.
func TestOpenRouteExact(t *testing.T) {
	for _, p := range []string{"/api/v1/admin/subscription", "/api/v1/admin/subscription/pay", "/api/v1/auth/me", "/api/v1/events"} {
		if !openRoute(p) {
			t.Errorf("%s should stay open", p)
		}
	}
	for _, p := range []string{"/api/v1/admin/orders/1/events", "/api/v1/admin/x/admin/subscription", "/api/v1/admin/subscription/payments/1", "/other/auth/me"} {
		if openRoute(p) {
			t.Errorf("%s should not stay open", p)
		}
	}
}
