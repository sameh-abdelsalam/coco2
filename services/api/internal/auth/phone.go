package auth

import (
	"strings"

	"coco/services/api/internal/platform/egypt"
)

// PhoneError is the one wrong-number message (egypt.PhoneError).
const PhoneError = egypt.PhoneError

// validEmail is the light check for the optional contact email.
func validEmail(e string) bool {
	at := strings.LastIndex(e, "@")
	return at >= 1 && strings.Contains(e[at:], ".") && !strings.ContainsAny(e, " \r\n<>,;")
}
