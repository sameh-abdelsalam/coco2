// Package domains connects a store to the merchant's own domain (owner, 2026-11-28), with no work
// by hand for any store: the merchant enters the domain and adds one DNS record; the worker sees
// the record, gets a free certificate from Let's Encrypt, writes it where nginx reads it by name,
// and renews it before it ends. The store then opens at https://<domain>/.
package domains

import (
	"errors"
	"net"
	"regexp"
	"strings"
	"time"
)

// Status of a store's domain.
const (
	StatusPending = "pending" // waiting for the DNS record
	StatusIssuing = "issuing" // DNS is right, the certificate is being made
	StatusReady   = "ready"   // the certificate is made, the previous website still has the domain
	StatusActive  = "active"  // the store opens on the domain
	StatusFailed  = "failed"  // the last try failed; Message says why
)

// Domain is a store's custom domain as the dashboard shows it.
type Domain struct {
	Domain        string     `json:"domain"`
	Status        string     `json:"status"`
	Message       string     `json:"message,omitempty"`
	WithWWW       bool       `json:"withWww"`
	CheckedAt     *time.Time `json:"checkedAt,omitempty"`
	NextCheckAt   time.Time  `json:"nextCheckAt"`
	CertExpiresAt *time.Time `json:"certExpiresAt,omitempty"`
	// DNS is what the merchant adds at their domain company.
	DNS []Record `json:"dns"`
	// Verify are the TXT records that make the certificate while the domain's previous website
	// still works, so moving the domain never stops the store.
	Verify []Record `json:"verify,omitempty"`
}

// Record is one DNS record the merchant adds.
type Record struct {
	Type  string `json:"type"` // CNAME, A or TXT
	Name  string `json:"name"` // @ for the bare domain, or the sub part (shop)
	Value string `json:"value"`
}

var (
	ErrInvalid  = errors.New("اكتب دومينًا صحيحًا مثل shop.example.com، بدون https:// وبدون مسار.")
	ErrPlatform = errors.New("هذا الدومين تابع لمنصة CoCo Orders، اكتب دومينك الخاص.")
	ErrTaken    = errors.New("هذا الدومين مربوط بمتجر آخر.")
	ErrNotFound = errors.New("لا يوجد دومين مربوط بالمتجر.")
)

var labelRe = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$`)

// Normalize turns what the merchant typed into a bare lower-case host name: it drops a scheme,
// a path, a port and a trailing dot. "www." stays when typed (the bare domain is then not added).
func Normalize(in string, platformHost string) (string, error) {
	s := strings.ToLower(strings.TrimSpace(in))
	s = strings.TrimPrefix(strings.TrimPrefix(s, "https://"), "http://")
	if i := strings.IndexAny(s, "/?#"); i >= 0 {
		s = s[:i]
	}
	if h, _, err := net.SplitHostPort(s); err == nil {
		s = h
	}
	s = strings.TrimSuffix(s, ".")
	if len(s) < 4 || len(s) > 253 || net.ParseIP(s) != nil {
		return "", ErrInvalid
	}
	labels := strings.Split(s, ".")
	if len(labels) < 2 {
		return "", ErrInvalid
	}
	for _, l := range labels {
		if !labelRe.MatchString(l) {
			return "", ErrInvalid
		}
	}
	if tld := labels[len(labels)-1]; len(tld) < 2 || strings.Trim(tld, "0123456789") == "" {
		return "", ErrInvalid
	}
	p := strings.ToLower(strings.TrimSpace(platformHost))
	p = strings.TrimPrefix(strings.TrimPrefix(p, "https://"), "http://")
	if i := strings.IndexAny(p, "/?#"); i >= 0 {
		p = p[:i]
	}
	if h, _, err := net.SplitHostPort(p); err == nil {
		p = h
	}
	p = strings.TrimSuffix(p, ".")
	if s == p || strings.HasSuffix(s, "."+p) {
		return "", ErrPlatform
	}
	return s, nil
}

// IsApex reports a bare domain (example.com, or example.com.eg style two-part country domains),
// which cannot take a CNAME record and needs an A record instead.
func IsApex(domain string) bool { return len(strings.Split(domain, ".")) == apexLabels(domain) }

// apexLabels is how many labels the registered domain itself takes: two (example.com), or
// three under a country second level (example.com.eg, example.co.uk).
func apexLabels(domain string) int {
	labels := strings.Split(domain, ".")
	if len(labels) >= 3 && len(labels[len(labels)-1]) == 2 {
		switch labels[len(labels)-2] {
		case "com", "net", "org", "co", "edu", "gov", "info", "biz", "name", "sci":
			return 3
		}
	}
	return 2
}

// relativeName is the DNS record name for domain inside its registered domain's zone:
// "@" for the bare domain, "shop" for shop.example.com, "a.b" for a.b.example.com and
// "www.shop" for www.shop.example.com.
func relativeName(domain string) string {
	labels := strings.Split(domain, ".")
	if n := len(labels) - apexLabels(domain); n > 0 {
		return strings.Join(labels[:n], ".")
	}
	return "@"
}

// Records are the DNS records to add for a domain: a CNAME to the platform's host for a sub domain,
// or an A record for each of the platform's addresses for a bare domain.
func Records(domain, platformHost string, platformIPs []string) []Record {
	if !IsApex(domain) {
		return []Record{{Type: "CNAME", Name: relativeName(domain), Value: platformHost}}
	}
	out := []Record{}
	for _, ip := range platformIPs {
		parsed := net.ParseIP(ip)
		if parsed == nil {
			continue
		}
		if parsed.To4() != nil {
			out = append(out, Record{Type: "A", Name: "@", Value: parsed.String()})
		} else {
			out = append(out, Record{Type: "AAAA", Name: "@", Value: parsed.String()})
		}
	}
	return out
}

// nextCheck is how long to wait before checking a domain again: a minute at first, then longer,
// up to half an hour, so a merchant who just added the record sees it work quickly.
func nextCheck(attempts int) time.Duration {
	d := time.Minute
	for i := 0; i < attempts && d < 30*time.Minute; i++ {
		d *= 2
	}
	return min(d, 30*time.Minute)
}

// renewBefore is how long before the certificate ends it is renewed (Let's Encrypt gives 90 days).
const renewBefore = 30 * 24 * time.Hour
