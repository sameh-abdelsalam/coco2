package domains

import (
	"context"
	"net"
	"slices"
	"strings"
)

// Resolver looks up a host's addresses and TXT records (net.DefaultResolver in production, a fake in tests).
type Resolver interface {
	LookupHost(ctx context.Context, host string) ([]string, error)
	LookupTXT(ctx context.Context, host string) ([]string, error)
}

// pointsAt reports whether every address of the domain is one of the platform's addresses. A
// domain behind a proxy (such as Cloudflare's orange cloud) answers other addresses and fails.
// elsewhere says the domain answers another address: a website may be working there now.
func pointsAt(ctx context.Context, r Resolver, domain string, platform []string) (ok, elsewhere bool, why string) {
	got, err := r.LookupHost(ctx, domain)
	if err != nil || len(got) == 0 {
		return false, false, "لم يظهر سجل DNS للدومين بعد. أضف السجل الموضح عند شركة الدومين، وقد يستغرق ظهوره من دقائق إلى بضع ساعات."
	}
	slices.Sort(got) // DNS turns the order around: the same problem must read the same
	for _, ip := range got {
		if !slices.Contains(platform, ip) {
			return false, true, "الدومين يشير إلى عنوان آخر (" + strings.Join(got, "، ") + "). عدّل السجل ليطابق الموضح، وإذا كان الدومين على Cloudflare فأوقف البروكسي (السحابة البرتقالية) لهذا السجل."
		}
	}
	return true, false, ""
}

// hasTXT reports whether every record of the order is in place.
func hasTXT(ctx context.Context, r Resolver, records []TXT) bool {
	for _, t := range records {
		got, err := r.LookupTXT(ctx, t.Host)
		if err != nil || !slices.Contains(got, t.Value) {
			return false
		}
	}
	return true
}

// platformIPs are the addresses of the platform's host (the server the domains point at).
func platformIPs(ctx context.Context, r Resolver, host string) []string {
	ips, err := r.LookupHost(ctx, host)
	if err != nil {
		return nil
	}
	out := []string{}
	for _, ip := range ips {
		if p := net.ParseIP(ip); p != nil {
			out = append(out, p.String())
		}
	}
	return out
}
