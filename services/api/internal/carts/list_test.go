package carts

import (
	"net/url"
	"testing"
	"time"
)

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

// The list period is Cairo days, like Stats: a cart registered at 01:30 Cairo on 2 December
// is in the 2 December list, not in 1 December's (UTC).
func TestParseListParamsCairoDays(t *testing.T) {
	p := ParseListParams(url.Values{"from": {"2026-12-02"}, "to": {"2026-12-02"}, "page": {"999999999"}})
	at := time.Date(2026, 12, 1, 23, 30, 0, 0, time.UTC) // 01:30 Cairo, 2 December
	if at.Before(p.From) || !at.Before(p.To) {
		t.Fatalf("period %v..%v does not hold %v", p.From, p.To, at)
	}
	if p.Page != 100000 {
		t.Fatalf("page = %d, want the cap", p.Page)
	}
}
