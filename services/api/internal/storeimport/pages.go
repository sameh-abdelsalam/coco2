package storeimport

import (
	"context"
	"errors"
	"html"
	"net/url"
	"regexp"
	"slices"
	"strings"
)

// The other stores are read from what they publish for Google: the sitemap lists their pages, and
// each product page carries its data (productpage.go).

const maxSitemaps = 30

var (
	productLink = regexp.MustCompile(`(?i)/products?/[^/]|/p\d+/?$|/shop/[^/]+-\d+/?$|/items?/[^/]|/منتج`)
	prestaLink  = regexp.MustCompile(`/\d+-[^/]+\.html$`)
	productID   = regexp.MustCompile(`(?:^|&)product_id=\d`)
	productMap  = regexp.MustCompile(`(?i)product`)
	otherMap    = regexp.MustCompile(`(?i)product[-_]?(cat|tag|brand)|categor|image`)
	language    = regexp.MustCompile(`^/(ar|en|fr)(?:[-_][a-zA-Z]{2})?(?:/|$)`)
	sallaID     = regexp.MustCompile(`/(p\d+)/?$`)
)

func readPages(ctx context.Context, s *site, task string) (batch, error) {
	if task == "" {
		return listPages(ctx, s)
	}
	links := strings.Split(task, "\n")
	if len(links) > perLinks {
		return batch{}, errAddress
	}
	for i, l := range links {
		own, ok := s.own(l)
		if !ok {
			return batch{}, errAddress
		}
		links[i] = own
	}
	found := make([]Product, len(links))
	refused, failed := make([]bool, len(links)), make([]bool, len(links))
	each(len(links), func(i int) {
		a, err := s.get(ctx, links[i])
		if err != nil {
			refused[i], failed[i] = errors.Is(err, errBlocked), err != errNotStore // a removed page is not a loss
			return
		}
		found[i] = productOf(readPage(a.body), a.at)
		found[i].Link = links[i]
	})
	out := batch{missed: count(failed)}
	for _, p := range found {
		out.add(p)
	}
	// A website that starts refusing half way is said, not shown as "no products here".
	if !slices.Contains(refused, false) {
		return batch{}, errBlocked
	}
	return out, nil
}

func listPages(ctx context.Context, s *site) (batch, error) {
	links, missed, err := sitemapLinks(ctx, s)
	if err != nil {
		return batch{}, err
	}
	links, cut := productLinks(links)
	if len(links) == 0 {
		return batch{}, errNotStore
	}
	out := batch{missed: missed, cut: cut}
	out.tasks(links)
	return out, nil
}

// tasks adds the pages to read, a few in each task.
func (b *batch) tasks(links []string) {
	for part := range slices.Chunk(links, perLinks) {
		b.todo = append(b.todo, strings.Join(part, "\n"))
	}
}

// mapLoc is an address in a sitemap. It is found as text, not read as XML, so a list that is cut or
// badly written still gives what it has: its prefix (image: is a picture), the CDATA mark, the text.
var (
	mapLoc   = regexp.MustCompile(`<(?:([\w.-]+):)?loc>\s*(<!\[CDATA\[)?\s*([^<\]]+)`)
	mapIndex = regexp.MustCompile(`<(?:[\w.-]+:)?sitemapindex`)
)

// sitemapLinks reads the store's sitemap and the ones it lists (the products' own ones when named);
// missed counts the listed ones that did not open.
func sitemapLinks(ctx context.Context, s *site) (links []string, missed int, err error) {
	start := []string{s.url("/sitemap.xml")}
	if a, err := s.get(ctx, s.url("/robots.txt")); err == nil {
		for _, line := range strings.Split(string(a.body), "\n") {
			if key, value, ok := strings.Cut(line, ":"); ok && strings.EqualFold(strings.TrimSpace(key), "sitemap") {
				start = append(start, strings.TrimSpace(value))
			}
		}
	}
	start = append(start, s.url("/sitemap_index.xml"))

	failed := errNotStore
	read, asked := 0, map[string]bool{}
	var open func(list []string, depth int, stopAtFirst bool)
	open = func(list []string, depth int, stopAtFirst bool) {
		for _, l := range list {
			own, ok := s.own(l)
			if !ok || asked[own] {
				continue
			}
			if read == maxSitemaps || len(links) >= maxProducts*4 || ctx.Err() != nil {
				missed++
				continue
			}
			asked[own] = true
			read++
			a, err := s.getUpTo(ctx, own, maxList)
			if err != nil {
				if errors.Is(err, errBlocked) {
					failed = err
				}
				if depth > 0 && err != errNotStore {
					missed++
				}
				continue
			}
			if a.cut {
				missed++
			}
			isIndex := mapIndex.Match(a.body)
			var all, products []string
			for _, m := range mapLoc.FindAllSubmatch(a.body, -1) {
				if prefix := string(m[1]); prefix == "image" || prefix == "video" {
					continue
				}
				loc := strings.TrimSpace(string(m[3]))
				if len(m[2]) == 0 { // CDATA is written as it is
					loc = html.UnescapeString(loc)
				}
				if !isIndex {
					if own, ok := s.own(loc); ok {
						links = append(links, own)
					}
					continue
				}
				all = append(all, loc)
				if productMap.MatchString(loc) && !otherMap.MatchString(loc) {
					products = append(products, loc)
				}
			}
			if depth < 2 {
				if len(products) > 0 {
					all = products
				}
				open(all, depth+1, false)
			}
			if stopAtFirst && len(links) > 0 {
				return
			}
		}
	}
	open(start, 0, true)
	if len(links) == 0 {
		return nil, 0, failed
	}
	return links, missed, nil
}

// productLinks keeps the links of products, each product once: a store in two languages lists every
// product twice, and the Arabic page is the one kept. A store whose addresses tell nothing gives
// them all: a page without a product adds nothing.
func productLinks(links []string) (out []string, cut bool) {
	var all, products, presta []string
	for _, l := range links {
		u, err := url.Parse(l)
		if err != nil || u.Path == "" || u.Path == "/" {
			continue
		}
		all = append(all, l)
		if productLink.MatchString(u.Path) || productID.MatchString(u.RawQuery) {
			products = append(products, l)
		} else if prestaLink.MatchString(u.Path) {
			presta = append(presta, l)
		}
	}
	if len(products) == 0 && len(presta)*2 >= len(all) {
		products = presta // PrestaShop; a few such names in another store tell nothing
	}
	if len(products) == 0 {
		products = all
	}

	place := map[string]int{} // where a product is in out
	for _, l := range products {
		key, rank := productKey(l)
		if at, had := place[key]; !had {
			if len(out) < maxProducts {
				place[key] = len(out)
				out = append(out, l)
			} else {
				cut = true
			}
		} else if _, kept := productKey(out[at]); rank < kept {
			out[at] = l
		}
	}
	return out, cut
}

// productKey is the address without its language, and how much that language is wanted (0 is first).
func productKey(link string) (key string, rank int) {
	u, err := url.Parse(link)
	if err != nil {
		return link, 2
	}
	path := u.Path
	rank = 1
	if m := language.FindStringSubmatch(path); m != nil {
		path = "/" + strings.TrimPrefix(path[len(m[0]):], "/")
		if rank = 2; m[1] == "ar" {
			rank = 0
		}
	}
	if m := sallaID.FindStringSubmatch(path); m != nil {
		return m[1], rank // the name before the number is translated too
	}
	return path + "?" + u.RawQuery, rank
}
