package egypt

import "testing"

func TestSignInPhone(t *testing.T) {
	for in, want := range map[string]string{
		"010 1234 5678":     "01012345678",
		"+20 10 1234 5678":  "01012345678",
		"0020 10 1234 5678": "01012345678",
		"٠١٠١٢٣٤٥٦٧٨":       "01012345678",
		"1012345678":        "01012345678", // leading zero left off
		"١٠١٢٣٤٥٦٧٨":        "01012345678",
	} {
		if got := SignInPhone(in); got != want || !IsMobile(got) {
			t.Fatalf("%q = %q", in, got)
		}
	}
}

func TestIntl(t *testing.T) {
	for _, in := range []string{"01012345678", "+20 10 1234 5678", "00201012345678", "1012345678", "٠١٠١٢٣٤٥٦٧٨"} {
		if got := Intl(in); got != "201012345678" {
			t.Fatalf("Intl(%q) = %q", in, got)
		}
	}
}
