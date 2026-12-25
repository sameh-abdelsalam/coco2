package storefront

import "testing"

// Merchants write an account in several ways; the store page needs a full link or it shows no icon.
func TestAccountLink(t *testing.T) {
	for _, c := range []struct{ platform, in, want string }{
		{"facebook", " facebook.com/x ", "https://facebook.com/x"},
		{"tiktok", "https://tiktok.com/@x", "https://tiktok.com/@x"},
		{"tiktok", "@x.y", "https://tiktok.com/@x.y"},
		{"instagram", "x", "https://instagram.com/x"},
		{"instagram", "my store", ""},
		{"instagram", "@", ""},
		{"other", "x", ""},
		{"facebook", "  ", ""},
	} {
		if got := accountLink(c.platform, c.in); got != c.want {
			t.Errorf("%s %q: %q, want %q", c.platform, c.in, got, c.want)
		}
	}
}
