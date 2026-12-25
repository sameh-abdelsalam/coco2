package storeimport

import (
	"context"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
)

// Easy Orders: every product comes from the public list a store's pages ask for their products,
// which knows the store by its Origin. A few requests read a whole store; page by page, the
// platform stops a reader after some seventy products, and a sitemap is there only when the owner
// turned it on. A task is a page of the list and the store's currency, which the list does not say.
const (
	easyPerPage  = 50
	easyProducts = "https://api.easy-orders.net/api/v1/products?limit=50&sort=created_at,asc&join=categories,variations.props,variants.variationProps&page="
)

var (
	easyTask     = regexp.MustCompile(`^([1-9]\d{0,3})(?: ([A-Z]{3}))?$`)
	currencyName = regexp.MustCompile(`^[A-Z]{3}$`)
)

func readEasy(ctx context.Context, s *site, task string) (batch, error) {
	page, currency := "1", ""
	if task != "" {
		m := easyTask.FindStringSubmatch(task)
		if m == nil {
			return batch{}, errAddress
		}
		page, currency = m[1], m[2]
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, easyProducts+page, nil)
	if err != nil {
		return batch{}, err
	}
	req.Header.Set("Origin", s.base.String())
	a, err := s.do(req, maxList) // fifty whole products, some with a very long description
	if err == nil && a.cut {
		err = errFailing
	}
	if err != nil {
		if task != "" || err == errNotStore || err == errBlocked {
			return batch{}, err
		}
		return batch{}, errFailing // busy or slow is the platform's own server, not the store: its sitemap is still tried
	}
	var in struct {
		Data []struct {
			easyItem
			Slug   string
			Hidden bool
		} `json:"data"`
		Pages int `json:"totalPages"`
	}
	if err := decode(a.body, &in); err != nil {
		return batch{}, err
	}

	var out batch
	tries := 0 // pages opened for the currency
	for _, e := range in.Data {
		if e.Hidden || e.Slug == "" {
			continue
		}
		p := e.product()
		p.Link = s.url("/products/" + url.PathEscape(e.Slug))
		if task == "" && currency == "" && tries < 3 {
			tries++
			if shown, err := s.get(ctx, p.Link); err == nil {
				if c := strings.ToUpper(strings.TrimSpace(readPage(shown.body).currency())); currencyName.MatchString(c) {
					currency = c
				}
			}
		}
		out.add(p)
	}
	for i := range out.products {
		out.products[i].Currency = currency // none: the merchant is asked
	}
	if page == "1" {
		last := min(in.Pages, maxProducts/easyPerPage)
		out.cut = last < in.Pages
		for n := 2; n <= last; n++ {
			next := strconv.Itoa(n)
			if currency != "" {
				next += " " + currency
			}
			out.todo = append(out.todo, next)
		}
	}
	return out, nil
}
