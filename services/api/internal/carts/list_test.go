package carts

import "testing"

// A search text must match itself in LIKE: backslash, percent and underscore are all literals
// (the same rule as every other list's escapeLike).
func TestEscapeLike(t *testing.T) {
	cases := []struct{ in, want string }{
		{"أحمد", "أحمد"},
		{"50%", `50\%`},
		{"a_b", `a\_b`},
		{`50\%`, `50\\\%`},
		{`a\b`, `a\\b`},
		{`abc\`, `abc\\`},
	}
	for _, tc := range cases {
		if got := escapeLike(tc.in); got != tc.want {
			t.Errorf("escapeLike(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}
