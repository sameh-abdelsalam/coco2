package main

import (
	"errors"
	"strings"
)

var errBadPhone = errors.New("invalid phone number")

// normalizePhone turns an Egyptian mobile (01xxxxxxxxx, +201..., 00201...) into international digits (201xxxxxxxxx).
// Other international numbers are accepted as plain digits.
func normalizePhone(raw string) (string, error) {
	var b strings.Builder
	for _, r := range raw {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	d := b.String()
	d = strings.TrimPrefix(d, "00")
	switch {
	case len(d) == 11 && strings.HasPrefix(d, "01"):
		d = "2" + d
	case len(d) == 10 && strings.HasPrefix(d, "1"):
		d = "20" + d
	}
	if len(d) < 10 || len(d) > 15 {
		return "", errBadPhone
	}
	return d, nil
}
