package main

import "testing"

func TestNormalizePhone(t *testing.T) {
	for raw, want := range map[string]string{
		"01012345678":      "201012345678", // Egyptian mobile without a country code
		"+20 10 1234 5678": "201012345678", // separators are dropped
		"00201012345678":   "201012345678", // 00 international prefix
		"1012345678":       "201012345678", // Egyptian mobile missing the leading 0
		"201234567890":     "201234567890", // other international numbers pass through
	} {
		if got, err := normalizePhone(raw); err != nil || got != want {
			t.Errorf("normalizePhone(%q) = %q, %v; want %q", raw, got, err, want)
		}
	}
	for _, raw := range []string{"", "12345", "0101234567890123456"} {
		if got, err := normalizePhone(raw); err == nil {
			t.Errorf("normalizePhone(%q) = %q; want an error", raw, got)
		}
	}
}
