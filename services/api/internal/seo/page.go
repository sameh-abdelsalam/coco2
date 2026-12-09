package seo

// Store pages with their search and share data written by the server (owner, 2026-12-09): nginx
// sends every store page here (Host and X-Original-URI); the answer is the store app's index.html
// with the page's title, description, canonical address, link preview (Open Graph) and structured
// data already in the head, so WhatsApp, Facebook and search engines read them without running
// the page script. The store app sets the same tags again in the browser (src/koko/seo.ts).

import (
	"context"
	"encoding/json"
	"errors"
	"html"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"coco/services/api/internal/domains"
	"coco/services/api/internal/storefront"
)

// PageData is what a store page head is written from (storefront.Service).
type PageData interface {
	Config(ctx context.Context, tid uuid.UUID) (storefront.Config, error)
	Product(ctx context.Context, tid uuid.UUID, ref string) (storefront.Product, error)
	Categories(ctx context.Context, tid uuid.UUID) ([]storefront.Category, error)
	Landing(ctx context.Context, tid uuid.UUID, slug, preview string) (storefront.LandingPage, error)
}

// Head is one page's search and share data.
type Head struct {
	Title, Description, URL, Image, Type string
	LD                                   []any
}

// WithPages turns on GET /seo/page; index is the store app's index.html on disk.
func (h *Handler) WithPages(data PageData, index string) *Handler {
	h.pages, h.index = data, &indexFile{path: index}
	return h
}

// indexFile is index.html, read again when a deploy replaces it.
type indexFile struct {
	path string
	mu   sync.Mutex
	mod  time.Time
	body string
}

func (f *indexFile) read() (string, error) {
	st, err := os.Stat(f.path)
	if err != nil {
		return "", err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if !st.ModTime().Equal(f.mod) {
		b, err := os.ReadFile(f.path)
		if err != nil {
			return "", err
		}
		f.body, f.mod = string(b), st.ModTime()
	}
	return f.body, nil
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	index, err := h.index.read()
	if err != nil {
		http.Error(w, "error", http.StatusInternalServerError) // nginx falls back to the plain file
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	host := h.host(r)
	tid, err := h.domains.ByHost(r.Context(), host)
	if err != nil {
		if errors.Is(err, domains.ErrNotFound) {
			w.WriteHeader(http.StatusNotFound)
		} else {
			w.WriteHeader(http.StatusInternalServerError)
		}
		_, _ = w.Write([]byte(index)) // the app shows its own "not found" or error
		return
	}
	path := r.Header.Get("X-Original-URI")
	if u, err := url.Parse(path); err == nil {
		path = u.Path
	}
	head, err := BuildHead(r.Context(), h.pages, tid, "https://"+host, path)
	if err != nil {
		_, _ = w.Write([]byte(index))
		return
	}
	_, _ = w.Write([]byte(Inject(index, head)))
}

func clip(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	if r := []rune(s); len(r) > n {
		return string(r[:n-1]) + "…"
	}
	return s
}

func absolute(base, img string) string {
	if img == "" || strings.HasPrefix(img, "http://") || strings.HasPrefix(img, "https://") {
		return img
	}
	return base + "/" + strings.TrimPrefix(img, "/")
}

// BuildHead finds the page at path (home, /product/<ref>, /category/<slug>, /<landing slug>).
// A page that does not exist gets the store's own head; the app shows its "not found".
func BuildHead(ctx context.Context, d PageData, tid uuid.UUID, base, path string) (Head, error) {
	cfg, err := d.Config(ctx, tid)
	if err != nil {
		return Head{}, err
	}
	store := cfg.Store.Name
	desc := cfg.Store.Bio
	if desc == "" {
		desc = "تسوق من " + store + " واطلب بسهولة مع الدفع عند الاستلام والتوصيل لكل المحافظات."
	}
	hd := Head{Title: store, Description: clip(desc, 160), URL: base + "/", Image: absolute(base, cfg.Store.Logo), Type: "website"}
	hd.LD = []any{map[string]any{"@context": "https://schema.org", "@type": "Store", "name": store, "url": base + "/", "logo": hd.Image}}
	parts := strings.Split(strings.Trim(path, "/"), "/")
	seg := func(i int) string {
		s, _ := url.PathUnescape(parts[i])
		return s
	}
	switch {
	case len(parts) == 2 && parts[0] == "product":
		p, err := d.Product(ctx, tid, seg(1))
		if err != nil {
			return hd, nil
		}
		return productHead(base, store, path, p), nil
	case len(parts) == 2 && parts[0] == "category":
		cats, err := d.Categories(ctx, tid)
		if err != nil {
			return hd, nil
		}
		for _, c := range cats {
			if c.Slug == seg(1) || c.ID == seg(1) {
				hd.Title = c.Name + " | " + store
				hd.Description = clip(c.Description, 160)
				if hd.Description == "" {
					hd.Description = c.Name + " من " + store + "."
				}
				if c.Image != "" {
					hd.Image = absolute(base, c.Image)
				}
				hd.URL = base + path
				return hd, nil
			}
		}
	case len(parts) == 1 && parts[0] == "products":
		hd.Title, hd.URL = "المنتجات | "+store, base+path
	case len(parts) == 1 && parts[0] != "":
		pg, err := d.Landing(ctx, tid, parts[0], "")
		if err != nil {
			return hd, nil
		}
		hd.Title, hd.URL = pg.Title+" | "+store, base+path
		if pg.Description != "" {
			hd.Description = clip(pg.Description, 160)
		}
		if pg.ProductID != "" {
			if p, err := d.Product(ctx, tid, pg.ProductID); err == nil {
				ph := productHead(base, store, path, p)
				ph.Title, ph.Description = hd.Title, hd.Description
				return ph, nil
			}
		}
	}
	return hd, nil
}

func productHead(base, store, path string, p storefront.Product) Head {
	title := p.Name
	desc := p.Description
	if sp := p.StorePage; sp != nil {
		if sp.SeoTitle != "" {
			title = sp.SeoTitle
		}
		if sp.SeoDescription != "" {
			desc = sp.SeoDescription
		} else if sp.ShortDescription != "" {
			desc = sp.ShortDescription
		}
	}
	if desc == "" {
		desc = p.Name
	}
	var imgs []string
	for _, i := range append([]string{p.Image}, p.Images...) {
		if i != "" {
			imgs = append(imgs, absolute(base, i))
		}
	}
	img := ""
	if len(imgs) > 0 {
		img = imgs[0]
	}
	low, high, n := p.PriceFrom, p.PriceFrom, 0
	inStock := false
	for _, v := range p.Variants {
		if v.Price <= 0 {
			continue
		}
		if n == 0 || v.Price < low {
			low = v.Price
		}
		if n == 0 || v.Price > high {
			high = v.Price
		}
		n++
		if v.Availability != storefront.SoldOut {
			inStock = true
		}
	}
	inStock = inStock && p.Available
	avail := "https://schema.org/OutOfStock"
	if inStock {
		avail = "https://schema.org/InStock"
	}
	offer := map[string]any{"@type": "Offer", "priceCurrency": "EGP", "price": low.EGP(), "availability": avail, "url": base + path}
	if n > 1 && high != low {
		offer = map[string]any{"@type": "AggregateOffer", "priceCurrency": "EGP", "lowPrice": low.EGP(), "highPrice": high.EGP(), "offerCount": n, "availability": avail, "url": base + path}
	}
	return Head{
		Title: title + " | " + store, Description: clip(desc, 160), URL: base + path, Image: img, Type: "product",
		LD: []any{map[string]any{
			"@context": "https://schema.org", "@type": "Product", "name": p.Name, "description": clip(desc, 500),
			"image": imgs, "sku": p.Number, "brand": map[string]any{"@type": "Brand", "name": store}, "offers": offer,
		}},
	}
}

// The default head lines of the store app's index.html that a page head replaces.
var defaults = []string{"<title>", `<meta name="description"`, `<meta property="og:title"`, `<meta property="og:description"`, `<meta property="og:type"`}

// Inject writes the head into index.html: the default title and description lines go, the page's
// tags go in before </head>. Every value is escaped; JSON-LD cannot close its script tag.
func Inject(index string, hd Head) string {
	lines := strings.Split(index, "\n")
	kept := lines[:0]
	for _, l := range lines {
		t := strings.TrimSpace(l)
		drop := false
		for _, d := range defaults {
			if strings.HasPrefix(t, d) {
				drop = true
			}
		}
		if !drop {
			kept = append(kept, l)
		}
	}
	e := html.EscapeString
	var b strings.Builder
	b.WriteString("<title>" + e(hd.Title) + "</title>\n")
	meta := func(attr, key, val string) {
		if val != "" {
			b.WriteString(`<meta ` + attr + `="` + key + `" content="` + e(val) + "\" />\n")
		}
	}
	meta("name", "description", hd.Description)
	b.WriteString(`<link rel="canonical" href="` + e(hd.URL) + "\" />\n")
	meta("property", "og:title", hd.Title)
	meta("property", "og:description", hd.Description)
	meta("property", "og:type", hd.Type)
	meta("property", "og:url", hd.URL)
	meta("property", "og:image", hd.Image)
	meta("property", "og:locale", "ar_EG")
	for _, ld := range hd.LD {
		j, _ := json.Marshal(ld) // Marshal escapes < and >, so the text cannot end the script
		b.WriteString(`<script type="application/ld+json" data-koko-ld>` + string(j) + "</script>\n")
	}
	out := strings.Join(kept, "\n")
	return strings.Replace(out, "</head>", b.String()+"</head>", 1)
}
