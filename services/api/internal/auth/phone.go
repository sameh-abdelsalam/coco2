package auth

import (
	"strings"

	"coco/services/api/internal/platform/egypt"
)

// PhoneError is the one wrong-number message (egypt.PhoneError).
const PhoneError = egypt.PhoneError

// validEmail is the one email check (sign-up and email change): one @, a dotted domain, no
// spaces or controls, and the usual length caps, so a typo is refused before a code is sent to it.
func validEmail(e string) bool {
	if len(e) < 3 || len(e) > 254 || strings.Count(e, "@") != 1 ||
		strings.ContainsAny(e, " \t\r\n<>,;\"()[]\\") {
		return false
	}
	local, domain, _ := strings.Cut(e, "@")
	if local == "" || len(local) > 64 || strings.HasPrefix(local, ".") || strings.HasSuffix(local, ".") ||
		strings.Contains(local, "..") {
		return false
	}
	for _, r := range local {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' ||
			strings.ContainsRune("!#$%&'*+-/=?^_`{|}~.", r)) {
			return false
		}
	}
	labels := strings.Split(domain, ".")
	if len(labels) < 2 {
		return false
	}
	for i, label := range labels {
		if label == "" || len(label) > 63 || strings.HasPrefix(label, "-") || strings.HasSuffix(label, "-") {
			return false
		}
		for _, r := range label {
			if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-') {
				return false
			}
		}
		if i == len(labels)-1 && len(label) < 2 {
			return false
		}
	}
	return true
}
