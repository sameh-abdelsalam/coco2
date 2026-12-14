package customers

import (
	"net/url"
	"testing"
)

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
		{"+201012345678", true},
		{"00201012345678", true},
		{"+20 10 1234 5678", true},
		{"01312345678", false},
		{"0101234567", false},
	}
	for _, tc := range cases {
		if got := IsEgyptMobile(tc.phone); got != tc.want {
			t.Errorf("IsEgyptMobile(%q) = %v, want %v", tc.phone, got, tc.want)
		}
	}
}

// A search text must match itself in LIKE: backslash, percent and underscore are all literals.
func TestEscapeLike(t *testing.T) {
	cases := []struct{ in, want string }{
		{"سارة", "سارة"},
		{"100%", `100\%`},
		{"a_b", `a\_b`},
		{`100\%`, `100\\\%`},
		{`a\b`, `a\\b`},
		{`abc\`, `abc\\`},
	}
	for _, tc := range cases {
		if got := escapeLike(tc.in); got != tc.want {
			t.Errorf("escapeLike(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

// The forms of one Egyptian number are stored as one number.
func TestNormalizePhoneDropsCountryPrefix(t *testing.T) {
	for _, in := range []string{"01012345678", "+201012345678", "00201012345678", "٠١٠١٢٣٤٥٦٧٨"} {
		if got := NormalizePhone(in); got != "01012345678" {
			t.Errorf("NormalizePhone(%q) = %q", in, got)
		}
	}
}

// A page number past the end is an empty page, never an overflowed offset.
func TestParseListParamsCapsPage(t *testing.T) {
	if p := ParseListParams(url.Values{"page": {"999999999"}}); p.Page > 100000 {
		t.Fatalf("page %d", p.Page)
	}
}
