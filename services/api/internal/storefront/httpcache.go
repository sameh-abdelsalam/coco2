package storefront

import (
	"encoding/json"
	"hash/fnv"
	"net/http"
	"strconv"
	"strings"

	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/storekeys"
)

// writePublic answers a public catalog read (C5, 2026-12-10; live cache 2026-12-14). Every caller
// of the central API (our store, a merchant's own site with its store key) asks again on every view
// with the ETag it got: a 304 with no body while nothing changed, built from the server's kept copy
// (cache.go, no database read), so a merchant's change shows at once. `maxAge` is how long a shared
// cache in between may keep it. Vary on the store key: every store calls the same
// API address, so without it a browser that opened one store could be shown another's catalog.
func writePublic(w http.ResponseWriter, r *http.Request, maxAge int, v any) {
	body, err := json.Marshal(v)
	if err != nil {
		httpx.Internal(w)
		return
	}
	h := fnv.New64a()
	h.Write(body)
	etag := `W/"` + strconv.FormatUint(h.Sum64(), 36) + `"`
	w.Header().Add("Vary", storekeys.HeaderKey)
	w.Header().Set("Cache-Control", "public, no-cache, s-maxage="+strconv.Itoa(maxAge))
	w.Header().Set("ETag", etag)
	if etagMatches(r.Header.Get("If-None-Match"), etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = w.Write(append(body, '\n'))
}

// etagMatches reads If-None-Match as HTTP defines it: a comma list of tags compared weakly
// (a W/ prefix on either side is ignored), or * for any current tag.
func etagMatches(header, etag string) bool {
	for _, tag := range strings.Split(header, ",") {
		tag = strings.TrimSpace(tag)
		if tag == "*" || strings.TrimPrefix(tag, "W/") == strings.TrimPrefix(etag, "W/") {
			return true
		}
	}
	return false
}
