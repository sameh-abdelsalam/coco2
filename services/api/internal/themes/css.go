package themes

import (
	"net/url"
	"regexp"
	"strings"
)

// The design's CSS styles every store page with no limit on what it may style (owner 2026-12-08),
// but it may load nothing from outside the platform: an outside address in CSS could follow
// customers or read what they type (attribute selectors with a background image). So every url()
// and @import must point at the store itself, the platform's image storage, or be an inline image.

var (
	cssURL    = regexp.MustCompile(`(?i)url\(\s*(['"]?)([^'")]*)['"]?\s*\)`)
	cssImport = regexp.MustCompile(`(?i)@import`)
	cssEscape = regexp.MustCompile(`\\`) // any escape: \75 rl and u\rl both read as url
	cssBad    = regexp.MustCompile(`(?i)expression\s*\(|behavior\s*:|-moz-binding|</\s*style`)
	// image-set("x.png" 1x) and src("x") load an address written as a bare string, without url().
	cssBareSrc = regexp.MustCompile(`(?i)(image-set|\bsrc)\([^;}]*['"]`)
)

// allowedHosts are the hosts CSS may load from (the store host and the image storage); set once at start.
var allowedHosts = map[string]bool{}

// AllowCSSHosts adds hosts (or full addresses) the design's CSS may load images and fonts from.
func AllowCSSHosts(hosts ...string) {
	for _, h := range hosts {
		if u, err := url.Parse(h); err == nil && u.Host != "" {
			h = u.Host
		}
		if h = strings.ToLower(strings.TrimSpace(h)); h != "" {
			allowedHosts[h] = true
		}
	}
}

// cssProblem returns why untrusted CSS is refused, or "".
func cssProblem(css string) string {
	// CSS escapes (\75 rl) could hide url( or @import from the checks: refuse them outright.
	if cssEscape.MatchString(css) {
		return "لا يُسمح بالرموز المُهرّبة (\\) في ملف التنسيق؛ اكتب النص كما هو."
	}
	if scriptTag.MatchString(css) || jsURL.MatchString(css) || cssBad.MatchString(css) {
		return "ملف التنسيق يحتوي على سكربت غير مسموح."
	}
	if cssImport.MatchString(css) {
		return "لا يُسمح بـ @import؛ ضع التنسيق كله في الملف نفسه."
	}
	for _, m := range cssURL.FindAllStringSubmatch(css, -1) {
		if !cssURLAllowed(strings.TrimSpace(m[2])) {
			return "رابط غير مسموح في ملف التنسيق: " + m[2] + ". الصور والخطوط من مكتبة صور المتجر أو مضمّنة (data:image) فقط."
		}
	}
	if cssBareSrc.MatchString(cssURL.ReplaceAllString(css, "")) {
		return "داخل image-set() أو src() اكتب كل صورة بصيغة url()."
	}
	// A url( the pattern above could not read (broken quotes) is refused too.
	if strings.Count(strings.ToLower(css), "url(") != len(cssURL.FindAllString(css, -1)) {
		return "صيغة url() غير صحيحة في ملف التنسيق."
	}
	return ""
}

func cssURLAllowed(raw string) bool {
	// Browsers read a backslash as a slash in an address and drop tabs and newlines, so
	// "/\evil.example" and "/<tab>/evil.example" open as protocol-relative outside addresses.
	if strings.ContainsAny(raw, "\\\t\r\n") {
		return false
	}
	low := strings.ToLower(raw)
	switch {
	case raw == "" || strings.HasPrefix(raw, "#"):
		return true // empty or an SVG fragment
	case strings.HasPrefix(low, "data:"):
		return strings.HasPrefix(low, "data:image/") || strings.HasPrefix(low, "data:font/") || strings.HasPrefix(low, "data:application/font")
	case strings.HasPrefix(raw, "/") && !strings.HasPrefix(raw, "//"):
		return true // the store's own address
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" {
		return false
	}
	return allowedHosts[strings.ToLower(u.Host)]
}
