// Package oldlinks keeps the addresses of a store's previous website and the page each one opens
// now (owner, 2026-12-13), so a store that moves in keeps its search results, ads and shared
// links: internal/seo answers an old address with a permanent redirect.
package oldlinks

import (
	"net/url"
	"regexp"
	"strings"
)

// maxPath bounds a saved address in bytes (the unique index cannot hold a much longer one).
const maxPath = 1000

// tracking are query parts that say where a visit came from, never which page it opens.
func tracking(name string) bool {
	switch name = strings.ToLower(name); name {
	case "fbclid", "gclid", "gbraid", "wbraid", "ttclid", "sccid", "srsltid", "msclkid", "igshid", "_ga", "_gl", "ref":
		return true
	}
	return strings.HasPrefix(name, "utm_")
}

// Key is how an old address is saved and looked up: without its host, decoded, in lower case and
// without the last slash. The query is kept only where it names the page (/?p=12, /index.php?id=3).
// It reports false when the address names no page of its own (empty, or only the home page).
func Key(raw string) (string, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" || len(raw) > 4*maxPath {
		return "", false
	}
	if _, rest, ok := strings.Cut(raw, "://"); ok {
		raw = afterHost(rest)
	} else if first, _, cut := strings.Cut(raw, "/"); first != "" {
		// "hala.com/products/x" written without https; "products/x" is a path.
		if cut && strings.Contains(first, ".") && !strings.Contains(first, "?") && !isFile(first) {
			raw = afterHost(raw)
		} else {
			raw = "/" + raw
		}
	}
	raw, _, _ = strings.Cut(raw, "#")
	path, query, _ := strings.Cut(raw, "?")
	if p, err := url.PathUnescape(path); err == nil {
		path = p
	}
	if !validUTF8(path) { // before ToLower, which would hide it
		return "", false
	}
	path = "/" + strings.Trim(strings.ToLower(path), "/")
	if path == "/" || isFile(path[strings.LastIndexByte(path, '/')+1:]) {
		if q := pageQuery(query); q != "" {
			path += "?" + q
		}
	}
	if path == "/" || len(path) > maxPath || strings.ContainsAny(path, "\x00\r\n") {
		return "", false
	}
	return path, true
}

func validUTF8(s string) bool { return strings.ToValidUTF8(s, "") == s }

func afterHost(s string) string {
	if i := strings.IndexAny(s, "/?#"); i >= 0 {
		if s[i] != '/' {
			return "/" + s[i:]
		}
		return s[i:]
	}
	return "/"
}

var fileRe = regexp.MustCompile(`(?i)\.(php|html?|aspx?|jsp|cgi)$`)

func isFile(segment string) bool { return fileRe.MatchString(segment) }

// pageQuery is the query without its tracking parts, in a fixed order.
func pageQuery(query string) string {
	q, _ := url.ParseQuery(query) // the readable pairs of a malformed query still count
	for name := range q {
		if tracking(name) {
			q.Del(name)
		}
	}
	return strings.ToLower(q.Encode())
}

func onlyTracking(query string) string {
	kept := []string{}
	for _, part := range strings.Split(query, "&") {
		if name, _, _ := strings.Cut(part, "="); tracking(name) {
			kept = append(kept, part)
		}
	}
	return strings.Join(kept, "&")
}

var targetRe = regexp.MustCompile(`^/(products|product/[^/?#\\\s]+|category/[^/?#\\\s]+|[a-z0-9][a-z0-9-]{0,62})?$`)

// Target is the page of the store an old address opens: the home page, the products page, a
// product, a category or a landing page. A full address copied from the new store is cut to its
// path, so a redirect can never leave the store.
func Target(raw string) (string, bool) {
	raw = strings.TrimSpace(raw)
	if _, rest, ok := strings.Cut(raw, "://"); ok {
		raw = afterHost(rest)
	}
	if i := strings.IndexAny(raw, "?#"); i >= 0 {
		raw = raw[:i]
	}
	if p, err := url.PathUnescape(raw); err == nil {
		raw = p
	}
	if len(raw) > 1 {
		raw = strings.TrimSuffix(raw, "/")
	}
	return raw, len(raw) <= maxPath && validUTF8(raw) && targetRe.MatchString(raw)
}
