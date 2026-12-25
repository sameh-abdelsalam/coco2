package uploads

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/webhooks"
)

// maxFetch is the largest picture read from another website (the dashboard's own limit, lib/images.ts).
const maxFetch = 8 << 20

var errNotImage = errors.New("not an image")

// fetching bounds the pictures one server reads at once (8 MB each), so many stores moving in
// together wait their turn instead of filling its memory.
var fetching = make(chan struct{}, 32)

// fetcher reads pictures from public addresses only (webhooks.PublicTransport resolves each host
// itself, redirects too), so an address in an import file can never reach the platform's servers.
var fetcher = &http.Client{
	Transport: webhooks.PublicTransport(),
	Timeout:   20 * time.Second,
	CheckRedirect: func(r *http.Request, via []*http.Request) error {
		if len(via) > 4 || !webhooks.PublicURL(r.URL) {
			return errNotImage
		}
		return nil
	},
}

// fetch answers POST /admin/uploads/fetch: the picture at an address, for the browser to resize and
// upload like a picked file (moving a store in; a browser cannot read other websites' pictures).
func (h *Handler) fetch(w http.ResponseWriter, r *http.Request) {
	var in struct {
		URL string `json:"url"`
	}
	if err := httpx.DecodeJSON(r, &in, 8<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات غير صحيحة.", nil)
		return
	}
	select {
	case fetching <- struct{}{}:
		defer func() { <-fetching }()
	case <-r.Context().Done():
		return // the browser left
	}
	data, kind, err := readRemote(r.Context(), fetcher, strings.TrimSpace(in.URL))
	if err != nil {
		httpx.Error(w, http.StatusUnprocessableEntity, "fetch_failed", "تعذّر جلب الصورة. تأكد أن رابطها يفتح، وأنها صورة لا تزيد على 8 ميجابايت.", nil)
		return
	}
	w.Header().Set("Content-Type", kind)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(data)
}

func readRemote(ctx context.Context, c *http.Client, raw string) ([]byte, string, error) {
	u, err := url.Parse(raw)
	if err != nil || !webhooks.PublicURL(u) {
		return nil, "", errNotImage
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, "", err
	}
	req.Header.Set("Accept", "image/webp,image/png,image/jpeg")
	req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; CoCoOrders)")
	res, err := c.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, "", errNotImage
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, maxFetch+1))
	if err != nil {
		return nil, "", err
	}
	kind := pictureKind(data)
	if len(data) > maxFetch || kind == "" {
		return nil, "", errNotImage
	}
	return data, kind, nil
}

// pictureKind is the type of a picture every browser draws, from its content, never the other
// website's word; empty for anything else. The browser saves it as WebP whatever it was.
func pictureKind(data []byte) string {
	switch kind := http.DetectContentType(data); kind {
	case "image/jpeg", "image/png", "image/webp", "image/gif":
		return kind
	}
	if len(data) > 12 && string(data[4:8]) == "ftyp" && (string(data[8:12]) == "avif" || string(data[8:12]) == "avis") {
		return "image/avif" // what many store builders serve now; Go does not name it
	}
	return ""
}
