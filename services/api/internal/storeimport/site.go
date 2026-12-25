package storeimport

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"coco/services/api/internal/webhooks"
)

const (
	maxPage   = 5 << 20  // one answer of the merchant's website
	maxList   = 16 << 20 // a sitemap, which holds up to 50,000 addresses; only its beginning is read past this
	userAgent = "Mozilla/5.0 (compatible; CoCoOrders)"
)

// client reads public addresses only (webhooks.PublicTransport resolves each host itself, redirects
// too), so a store address can never reach the platform's own servers.
var client = &http.Client{
	Transport: webhooks.PublicTransport(),
	Timeout:   20 * time.Second,
	CheckRedirect: func(r *http.Request, via []*http.Request) error {
		if len(via) > 4 || !webhooks.PublicURL(r.URL) {
			return errAddress
		}
		return nil
	},
}

// site is the merchant's previous store.
type site struct {
	http *http.Client
	base *url.URL // scheme and host only
}

// parseSite reads the address a merchant typed: with or without https, and with any path.
func parseSite(raw string) (*url.URL, error) {
	raw = strings.TrimSpace(raw)
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || len(raw) > 2000 || !webhooks.PublicURL(u) || !strings.Contains(u.Hostname(), ".") {
		return nil, errAddress
	}
	return &url.URL{Scheme: u.Scheme, Host: strings.ToLower(u.Host)}, nil
}

func (s *site) url(path string) string { return s.base.String() + path }

// own turns a link of this store into one on its base address; false for another website.
func (s *site) own(link string) (string, bool) {
	u, err := s.base.Parse(strings.TrimSpace(link))
	if err != nil || bareHost(u) != bareHost(s.base) || !webhooks.PublicURL(u) {
		return "", false
	}
	u.Scheme, u.Host, u.Fragment = s.base.Scheme, s.base.Host, ""
	return u.String(), true
}

func bareHost(u *url.URL) string { return strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.") }

// answer is one read page. at is its address after redirects.
type answer struct {
	body   []byte
	header http.Header
	at     *url.URL
	cut    bool // it is longer than what was read
}

func (s *site) get(ctx context.Context, address string) (answer, error) {
	a, err := s.getUpTo(ctx, address, maxPage)
	if err == nil && a.cut {
		err = errFailing
	}
	return a, err
}

func (s *site) getUpTo(ctx context.Context, address string, limit int64) (answer, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return answer{}, errAddress
	}
	return s.do(req, limit)
}

func (s *site) do(req *http.Request, limit int64) (answer, error) {
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8") // a PrestaShop page asked for with "json" in it comes back empty
	req.Header.Set("Accept-Language", "ar,en;q=0.8")
	res, err := s.http.Do(req)
	if err != nil {
		return answer{}, err
	}
	defer res.Body.Close()
	out := answer{header: res.Header, at: res.Request.URL}
	switch res.StatusCode {
	case http.StatusOK:
	case http.StatusTooManyRequests:
		return out, errLimited
	case http.StatusUnauthorized, http.StatusForbidden, http.StatusServiceUnavailable:
		return out, errBlocked
	default:
		if res.StatusCode >= 500 {
			return out, errFailing
		}
		return out, errNotStore
	}
	if out.body, out.cut, err = readAll(res.Body, limit); err != nil {
		return out, err
	}
	// A sitemap may be a gzip file (.xml.gz), which is not the same as a compressed answer.
	if bytes.HasPrefix(out.body, []byte{0x1f, 0x8b}) {
		z, err := gzip.NewReader(bytes.NewReader(out.body))
		if err != nil {
			return out, errNotStore
		}
		if out.body, out.cut, err = readAll(z, limit); err != nil {
			return out, err
		}
	}
	return out, nil
}

func readAll(r io.Reader, limit int64) (b []byte, cut bool, err error) {
	b, err = io.ReadAll(io.LimitReader(r, limit+1))
	if int64(len(b)) > limit {
		return b[:limit], true, nil
	}
	return b, false, err
}

// json reads an address that answers JSON into v.
func (s *site) json(ctx context.Context, path string, v any) (http.Header, error) {
	a, err := s.get(ctx, s.url(path))
	if err != nil {
		return a.header, err
	}
	return a.header, decode(a.body, v)
}

// decode reads JSON into v. A field of an unexpected kind is left empty instead of losing the rest:
// what a product cannot do without is checked by tidy.
func decode(b []byte, v any) error {
	var kind *json.UnmarshalTypeError
	if err := json.Unmarshal(b, v); err != nil && !errors.As(err, &kind) {
		return errNotStore
	}
	return nil
}
