package auth

import (
	"slices"
	"testing"
)

func TestRequiredPermissions(t *testing.T) {
	cases := []struct {
		method, path string
		want         []string
	}{
		{"GET", "/api/v1/admin/orders", []string{"orders.view"}},
		{"POST", "/api/v1/admin/orders", []string{"orders.edit"}},
		{"POST", "/api/v1/admin/orders/o1/actions/confirm", []string{"orders.confirm"}},
		{"POST", "/api/v1/admin/orders/o1/actions/ship", []string{"orders.fulfil"}},
		{"POST", "/api/v1/admin/orders/o1/actions/confirm_transfer", []string{"money.transfers"}},
		{"GET", "/api/v1/admin/products", []string{"catalog.view", "catalog.manage", "orders.edit"}},
		{"PUT", "/api/v1/admin/products/p1", []string{"catalog.manage"}},
		{"DELETE", "/api/v1/admin/customers/c1", []string{"customers.manage"}},
		{"POST", "/api/v1/admin/returns/r1/receive", []string{"returns.manage"}},
		{"GET", "/api/v1/admin/settings", nil},
	}
	for _, c := range cases {
		if got := RequiredPermissions(c.method, c.path); !slices.Equal(got, c.want) {
			t.Errorf("%s %s: %v, want %v", c.method, c.path, got, c.want)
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
	if got := ValidPermissions(DefaultMemberPermissions); len(got) != len(DefaultMemberPermissions) {
		t.Errorf("defaults have unknown permissions")
	}
}
