package storefront

import "testing"

// Merchants write «facebook.com/x»; the store page needs a full link or it shows no icon.
func TestAccountLink(t *testing.T) {
	for in, want := range map[string]string{
		" facebook.com/x ": "https://facebook.com/x", "https://tiktok.com/@x": "https://tiktok.com/@x", "  ": "",
	} {
		if got := accountLink(in); got != want {
			t.Errorf("%q: %q, want %q", in, got, want)
		}
	}
}
