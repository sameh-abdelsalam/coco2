package themes

import (
	"net/url"
	"strconv"
)

// Ask is one visit to a store page: which page, its record (Ref), the search words, and for the
// pages that list products the page number and the order.
type Ask struct {
	Page, Ref, Q string
	PageNo       int
	Sort         string // newest (default) | price_asc | price_desc
}

var sorts = [][2]string{{"newest", "الأحدث"}, {"price_asc", "السعر: من الأقل"}, {"price_desc", "السعر: من الأعلى"}}

// Pagination is the `pagination` identifier of a page that lists products: ready links, so a theme
// needs no script and no arithmetic. path is the page's address as templates see it (escaped).
func Pagination(path, q, sort string, page, size, total int) map[string]any {
	known := false
	for _, s := range sorts {
		known = known || s[0] == sort
	}
	if !known {
		sort = sorts[0][0]
	}
	link := func(p int, by string) string {
		v := url.Values{}
		if q != "" {
			v.Set("q", q)
		}
		if by != sorts[0][0] {
			v.Set("sort", by)
		}
		if p > 1 {
			v.Set("page", strconv.Itoa(p))
		}
		if len(v) == 0 {
			return path
		}
		return path + "?" + esc(v.Encode())
	}
	pages := max((total+size-1)/size, 1)
	out := map[string]any{"page": page, "pages": pages, "total": total, "prev_url": "", "next_url": "", "sort": sort}
	if page > 1 {
		out["prev_url"] = link(page-1, sort)
	}
	if page < pages {
		out["next_url"] = link(page+1, sort)
	}
	options := []any{}
	for _, s := range sorts {
		options = append(options, map[string]any{"id": s[0], "label": s[1], "url": link(1, s[0]), "active": s[0] == sort})
	}
	out["sort_options"] = options
	return out
}
