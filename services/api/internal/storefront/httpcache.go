package storefront

import (
	"encoding/json"
	"hash/fnv"
	"net/http"
	"strconv"

	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/storekeys"
)

// writePublic answers a public catalog read (C5, 2026-12-10). The browser keeps it 10 s and may
// show it up to 60 s more while it asks again in the background; asking again with the ETag it got
// costs a 304 with no body when nothing changed. Vary on the store key: every store calls the same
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
	w.Header().Set("Cache-Control", "public, max-age="+strconv.Itoa(maxAge)+", stale-while-revalidate=60")
	w.Header().Set("ETag", etag)
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = w.Write(append(body, '\n'))
}
