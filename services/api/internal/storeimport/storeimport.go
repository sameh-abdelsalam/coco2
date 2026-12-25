// Package storeimport reads the products of a merchant's previous store from its public address, so
// moving to CoCo Orders needs a link and not typing (owner, 2026-12-25). It only reads and answers:
// the dashboard shows what was found, and saves it through the ordinary product routes.
//
// A store is read in small tasks the browser asks for one after another, so no request is long and
// nothing is kept on the server between them.
package storeimport

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"sync"
)

const (
	maxPictures    = 10     // the dashboard's own limit for one product
	maxVariants    = 100    // of one product; one with more is refused with its reason, never cut
	maxProducts    = 10_000 // of one store
	maxDescription = 20_000
	perLinks       = 8 // product pages read in one task
	parallel       = 4 // requests at once to the merchant's website
)

// Product is one product as the previous store shows it. Prices are in that store's currency.
type Product struct {
	Name           string    `json:"name"`
	Link           string    `json:"link"`
	Code           string    `json:"code,omitempty"`
	Category       string    `json:"category,omitempty"`
	Description    string    `json:"description,omitempty"`
	Pictures       []string  `json:"pictures"`
	Currency       string    `json:"currency,omitempty"`
	SeoTitle       string    `json:"seoTitle,omitempty"`
	SeoDescription string    `json:"seoDescription,omitempty"`
	Keywords       []string  `json:"keywords,omitempty"`
	Weight         float64   `json:"weight,omitempty"` // grams
	Variants       []Variant `json:"variants"`         // one without a name when the product has no options
	Cut            bool      `json:"cut,omitempty"`    // it has more options than can be moved
}

// Variant is one priced choice of a product.
type Variant struct {
	Name      string  `json:"name,omitempty"`
	Code      string  `json:"code,omitempty"`
	Price     float64 `json:"price"`
	CompareAt float64 `json:"compareAt,omitempty"`
	// Stock is nil when the website sells the variant but does not say how many are left.
	Stock   *int   `json:"stock"`
	Picture string `json:"picture,omitempty"`
}

// batch is what one task gave: products, and the tasks still to ask for.
type batch struct {
	products []Product
	todo     []string
	missed   int  // products (or lists of them) that are there but could not be read now
	cut      bool // the store has more than maxProducts
}

// reader reads the stores of one platform.
type reader struct {
	id, label string
	// signs are texts found only in the pages of this platform.
	signs []string
	// read does one task; the empty task is the first.
	read func(ctx context.Context, s *site, task string) (batch, error)
	// namedOnly: asked only about a store whose home page names it.
	namedOnly bool
}

// readers in the order they are tried when the home page tells nothing.
var readers = []reader{
	{"shopify", "Shopify", []string{"cdn.shopify.com", "myshopify.com"}, readShopify, false},
	{"woocommerce", "WooCommerce", []string{"wp-content/", "wp-json"}, readWoo, false},
	{"youcan", "YouCan", []string{"youcan.shop", "youcanshop", "Youcan."}, readYouCan, false},
	{"zid", "Zid", []string{"zid.store", "media.zid."}, readZid, false},
	{"wuilt", "Wuilt", []string{"wuiltstore.com", "wuiltweb.com"}, readWuilt, false},
	{"easyorders", "Easy Orders", []string{"easy-orders.net"}, readEasy, true},
	{"pages", "", nil, readPages, false},
}

// pageLabels name the platforms read page by page.
var pageLabels = []struct{ sign, label string }{
	{"easy-orders.net", "Easy Orders"}, {"easyorders", "Easy Orders"}, {"salla.sa", "Salla"}, {"salla.network", "Salla"},
	{`content="Odoo"`, "Odoo"}, {"expandcart", "ExpandCart"}, {"wixstatic.com", "Wix"}, {"Magento", "Magento"},
	{"prestashop", "PrestaShop"}, {"catalog/view/theme", "OpenCart"},
}

var (
	errNotStore = errors.New("storeimport: no products there")
	errBlocked  = errors.New("storeimport: the website refuses programs")
	errLimited  = fmt.Errorf("%w: too many requests", errBlocked)
	errAddress  = errors.New("storeimport: bad address")
	errFailing  = errors.New("storeimport: the website is failing now")
)

// tidy makes a product fit to show and save, and reports whether it can be sold (a name and a price).
func (p *Product) tidy() bool {
	p.Name = clip(oneLine(p.Name), 300)
	p.Code = clip(oneLine(p.Code), 100)
	p.Category = clip(oneLine(p.Category), 120)
	p.Description = clip(strings.TrimSpace(p.Description), maxDescription)
	p.SeoTitle = clip(oneLine(p.SeoTitle), 300)
	p.SeoDescription = clip(oneLine(p.SeoDescription), 1000)
	p.Currency = strings.ToUpper(strings.TrimSpace(p.Currency))
	p.Pictures = distinct(p.Pictures, maxPictures)
	p.Keywords = distinct(p.Keywords, 30)
	if !finite(p.Weight) {
		p.Weight = 0
	}

	kept := make([]Variant, 0, len(p.Variants))
	seen := map[string]bool{}
	for _, v := range p.Variants {
		if !finite(v.Price) || v.Price == 0 {
			continue
		}
		if len(kept) == maxVariants {
			p.Cut = true
			break
		}
		if !finite(v.CompareAt) || v.CompareAt <= v.Price {
			v.CompareAt = 0
		}
		if v.Stock != nil && *v.Stock < 0 {
			v.Stock = new(int)
		}
		v.Name, v.Code = clip(oneLine(v.Name), 200), clip(oneLine(v.Code), 100)
		// Two choices with one name (it happens in real stores) would be one line for the merchant.
		name := v.Name
		for n := 2; seen[v.Name]; n++ {
			v.Name = strings.TrimSpace(name + " " + strconv.Itoa(n))
		}
		seen[v.Name] = true
		kept = append(kept, v)
	}
	p.Variants = kept
	return p.Name != "" && len(kept) > 0
}

func finite(f float64) bool { return f >= 0 && !math.IsInf(f, 0) && !math.IsNaN(f) }

// unseen are marks copied with names from other programs (direction marks, zero-width spaces): they
// show nothing, and make two equal names differ.
var unseen = strings.NewReplacer("\u200b", "", "\u200e", "", "\u200f", "", "\u202a", "", "\u202b", "", "\u202c", "", "\u202d", "", "\u202e", "",
	"\u2066", "", "\u2067", "", "\u2068", "", "\u2069", "", "\ufeff", "")

func oneLine(s string) string { return strings.Join(strings.Fields(unseen.Replace(s)), " ") }

// clip shortens s to n characters.
func clip(s string, n int) string {
	if len(s) <= n {
		return s
	}
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

func distinct(list []string, limit int) []string {
	out, seen := []string{}, map[string]bool{}
	for _, s := range list {
		if s = strings.TrimSpace(s); s != "" && !seen[s] && len(out) < limit {
			seen[s] = true
			out = append(out, s)
		}
	}
	return out
}

// stockOf is the stock a website tells: none when it is not sold now, else the count when known.
func stockOf(available bool, count *int) *int {
	if !available {
		return new(int)
	}
	return count
}

// salePrice orders the two prices of a sale: what is paid, and what it was.
func salePrice(price, sale float64) (now, before float64) {
	if sale > 0 && sale < price {
		return sale, price
	}
	return price, 0
}

// pages adds the tasks of the numbered pages after the first.
func (b *batch) pages(total, perPage int) {
	last := (maxProducts + perPage - 1) / perPage
	b.cut = total > last
	for n := 2; n <= min(total, last); n++ {
		b.todo = append(b.todo, strconv.Itoa(n))
	}
}

func pageOf(task string) (int, error) {
	if task == "" {
		return 1, nil
	}
	n, err := strconv.Atoi(task)
	if err != nil || n < 1 || n > maxProducts {
		return 0, errAddress
	}
	return n, nil
}

// each runs f for every item, a few at once. A product that fails is left out by f itself.
func each(n int, f func(i int)) {
	var wg sync.WaitGroup
	slots := make(chan struct{}, parallel)
	for i := range n {
		wg.Add(1)
		slots <- struct{}{}
		go func() {
			// One broken page of a website never stops the server: its product is left out.
			defer func() { _ = recover(); <-slots; wg.Done() }()
			f(i)
		}()
	}
	wg.Wait()
}
