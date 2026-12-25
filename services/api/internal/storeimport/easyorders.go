package storeimport

import (
	"context"
	"net/http"
	"net/url"
	"strconv"
)

// Easy Orders: a store has a sitemap only when its owner turned it on, so the list comes from the
// public address every store page asks for its products, which knows the store by its Origin. The
// options are only on each product's page, read like any other (productpage.go).
const easyProducts = "https://api.easy-orders.net/api/v1/products?fields=slug,hidden&limit=100&sort=created_at,asc&page="

func readEasy(ctx context.Context, s *site, task string) (batch, error) {
	if task != "" {
		return readPages(ctx, s, task)
	}
	var links []string
	var out batch
	for page := 1; ; page++ {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, easyProducts+strconv.Itoa(page), nil)
		if err != nil {
			return batch{}, err
		}
		req.Header.Set("Origin", s.base.String())
		a, err := s.do(req, maxPage)
		if err != nil {
			return batch{}, err
		}
		var in struct {
			Data []struct {
				Slug   string
				Hidden bool
			} `json:"data"`
			Pages int `json:"totalPages"`
		}
		if err := decode(a.body, &in); err != nil {
			return batch{}, err
		}
		for _, p := range in.Data {
			if p.Slug != "" && !p.Hidden {
				links = append(links, s.url("/products/"+url.PathEscape(p.Slug)))
			}
		}
		if len(in.Data) == 0 || page >= in.Pages {
			break
		}
		if len(links) >= maxProducts {
			out.cut = true
			break
		}
	}
	out.tasks(links)
	return out, nil
}
