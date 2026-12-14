package auth

import (
	"strings"
	"testing"
)

func TestValidEmail(t *testing.T) {
	for _, e := range []string{"a@b.co", "owner+shop@al-noor.com.eg", "first.last@example.com"} {
		if !validEmail(e) {
			t.Errorf("%q refused", e)
		}
	}
	for _, e := range []string{"", "a@b", "a@@b.co", "a b@c.co", "a\t@b.co", "@b.co", "a@.co",
		"a@b..co", ".a@b.co", "a.@b.co", "a@-b.co", "a@b-.co", "a@b.c", "a\x01@b.co", "é@b.co",
		strings.Repeat("a", 65) + "@b.co", strings.Repeat("a", 250) + "@b.co"} {
		if validEmail(e) {
			t.Errorf("%q accepted", e)
		}
	}
}
