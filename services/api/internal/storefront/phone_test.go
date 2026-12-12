package storefront

import "testing"

// The forms an Egyptian customer actually types all land on the stored 01 form.
func TestCanonicalMobile(t *testing.T) {
	for in, want := range map[string]string{
		"01012345678":       "01012345678",
		"+201012345678":     "01012345678",
		"+20 101 234 5678":  "01012345678",
		"00201012345678":    "01012345678",
		"1012345678":        "01012345678",
		"٠١٠١٢٣٤٥٦٧٨":       "01012345678",
		"+٢٠١٠١٢٣٤٥٦٧٨":     "01012345678",
		"0101":              "0101", // still typing: kept, validation refuses it later
		"0212345678":        "0212345678",
		"":                  "",
	} {
		if got := canonicalMobile(in); got != want {
			t.Errorf("canonicalMobile(%q) = %q, want %q", in, got, want)
		}
	}
}
