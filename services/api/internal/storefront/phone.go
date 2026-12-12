package storefront

import (
	"strings"

	"coco/services/api/internal/platform/egypt"
)

// canonicalMobile is an Egyptian mobile as the store stores it (01xxxxxxxxx), however the
// customer typed it: Arabic-Indic digits, +20 or 0020 in front, or without the leading zero
// (1012345678). Anything else keeps its digits, so validation still refuses it by name.
func canonicalMobile(p string) string {
	d := egypt.SignInPhone(p)
	if len(d) == 13 && strings.HasPrefix(d, "20") {
		d = d[2:] // 20 010... typed with both the country code and the zero
	}
	if len(d) == 10 && d[0] == '1' && strings.ContainsRune("0125", rune(d[1])) {
		d = "0" + d
	}
	return d
}
