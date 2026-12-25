package egypt

import (
	"regexp"
	"strings"
)

var mobileRe = regexp.MustCompile(`^01[0125]\d{8}$`)

// LatinDigits turns Arabic-Indic digits into Latin ones and leaves the rest: digits are always English.
func LatinDigits(s string) string {
	return strings.Map(func(r rune) rune {
		switch {
		case r >= '٠' && r <= '٩':
			return '0' + (r - '٠')
		case r >= '۰' && r <= '۹':
			return '0' + (r - '۰')
		}
		return r
	}, s)
}

// NormalizePhone keeps digits only and turns Arabic-Indic digits into Latin ones, like phoneDigits in the dashboard.
func NormalizePhone(p string) string {
	var b strings.Builder
	for _, r := range LatinDigits(p) {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// SignInPhone is a typed sign-in mobile in its stored form: digits only, with a +20 or 0020 prefix
// dropped (+20 10... is 010...), and the leading zero restored when it was left off (10... is
// 010...), like normalizePhone in the dashboard. Customer phones keep NormalizePhone.
func SignInPhone(p string) string {
	d := NormalizePhone(p)
	switch {
	case strings.HasPrefix(d, "0020"):
		return "0" + d[4:]
	case strings.HasPrefix(d, "20") && len(d) == 12:
		return "0" + d[2:]
	case len(d) == 10 && d[0] == '1' && strings.ContainsRune("0125", rune(d[1])):
		return "0" + d
	}
	return d
}

// IsMobile reports an 11-digit number starting with 010, 011, 012 or 015.
func IsMobile(p string) bool { return mobileRe.MatchString(NormalizePhone(p)) }

// Intl turns a mobile in any typed form (+20, 0020, no leading zero, Arabic digits) into
// 201xxxxxxxxx, the form WhatsApp expects.
func Intl(p string) string {
	local := SignInPhone(p)
	if IsMobile(local) {
		return "2" + local
	}
	return NormalizePhone(p)
}

// PhoneError is the one wrong-number message, identical to PHONE_ERROR in the dashboard (src/lib/phone.ts).
const PhoneError = "رقم الهاتف غير صحيح.\nرقم الهاتف المصري 11 رقمًا ويبدأ بأحد الأرقام 010 أو 011 أو 012 أو 015."
