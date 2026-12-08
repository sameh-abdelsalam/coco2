package egypt

import (
	"regexp"
	"strings"
)

var mobileRe = regexp.MustCompile(`^01[0125]\d{8}$`)

// NormalizePhone keeps digits only and turns Arabic-Indic digits into Latin ones, like phoneDigits in the dashboard.
func NormalizePhone(p string) string {
	var b strings.Builder
	for _, r := range p {
		switch {
		case r >= '0' && r <= '9':
			b.WriteRune(r)
		case r >= '٠' && r <= '٩':
			b.WriteRune('0' + (r - '٠'))
		}
	}
	return b.String()
}

// SignInPhone is a typed sign-in mobile in its stored form: digits only, with a +20 or 0020 prefix
// dropped (+20 10... is 010...), like normalizePhone in the dashboard. Customer phones keep NormalizePhone.
func SignInPhone(p string) string {
	d := NormalizePhone(p)
	switch {
	case strings.HasPrefix(d, "0020"):
		return "0" + d[4:]
	case strings.HasPrefix(d, "20") && len(d) == 12:
		return "0" + d[2:]
	}
	return d
}

// IsMobile reports an 11-digit number starting with 010, 011, 012 or 015.
func IsMobile(p string) bool { return mobileRe.MatchString(NormalizePhone(p)) }

// Intl turns 01xxxxxxxxx into 201xxxxxxxxx, the form WhatsApp expects.
func Intl(p string) string { return "2" + NormalizePhone(p) }

// PhoneError is the one wrong-number message, identical to PHONE_ERROR in the dashboard (src/lib/phone.ts).
const PhoneError = "رقم الهاتف غير صحيح.\nرقم الهاتف المصري 11 رقمًا ويبدأ بأحد الأرقام 010 أو 011 أو 012 أو 015."
