package storeimport

import (
	"context"
	"encoding/json"
	"errors"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"golang.org/x/net/html"
)

// Wuilt sends the products of its shop page inside the page's own data (Next.js), 24 a page; the
// description is only on the product's page.

var flight = regexp.MustCompile(`self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)`)

const (
	wuiltProductMark = `{"__typename":"Product","id"`
	maxMarks         = 500 // tried in one page: a page made to waste time ends here
)

type wuiltProduct struct {
	Title    string
	Handle   string
	Images   []struct{ Src string }
	Variants *struct {
		Nodes []struct {
			Title      string
			Sku        string
			Quantity   *int
			Track      bool  `json:"trackQuantity"`
			Price      money `json:"price"`
			CompareAt  money `json:"compareAtPrice"`
			Image      struct{ Src string }
			Selections []struct{ Value any } `json:"selectedOptions"`
		}
	}
	Collections struct{ Nodes []struct{ Title string } }
	InStock     bool `json:"isInStock"`
}

type money struct {
	Amount   float64
	Currency string `json:"currencyCode"`
}

func readWuilt(ctx context.Context, s *site, task string) (batch, error) {
	page, err := pageOf(task)
	if err != nil {
		return batch{}, err
	}
	a, err := s.get(ctx, s.url("/shop?page="+strconv.Itoa(page)))
	if err != nil {
		return batch{}, err
	}
	in := wuiltProducts(a.body)
	if len(in) == 0 {
		if page == 1 {
			return batch{}, errNotStore
		}
		return batch{}, nil
	}
	found := make([]Product, len(in))
	each(len(in), func(i int) {
		p := in[i].product(s)
		if one, err := s.get(ctx, p.Link); err == nil {
			p.Description = readPage(one.body).first("og:description", "description")
		}
		found[i] = p
	})
	out := batch{}
	for _, p := range found {
		out.add(p)
	}
	if out.cut = page*len(in) >= maxProducts; !out.cut {
		out.todo = []string{strconv.Itoa(page + 1)}
	}
	return out, nil
}

func wuiltProducts(page []byte) []wuiltProduct {
	var b strings.Builder
	for _, m := range flight.FindAllSubmatch(page, -1) {
		var part string
		if json.Unmarshal(m[1], &part) == nil {
			b.WriteString(part)
		}
	}
	data := b.String()
	var out []wuiltProduct
	seen := map[string]bool{}
	for at, tried := 0, 0; tried < maxMarks; tried++ {
		i := strings.Index(data[at:], wuiltProductMark)
		if i < 0 {
			break
		}
		at += i
		var p wuiltProduct
		d := json.NewDecoder(strings.NewReader(data[at:]))
		var kind *json.UnmarshalTypeError
		if err := d.Decode(&p); err != nil && !errors.As(err, &kind) {
			at += len(wuiltProductMark)
			tried += 9 // a real page has hardly any broken one, and each may be read to its end
			continue
		}
		at += max(int(d.InputOffset()), len(wuiltProductMark))
		// A product inside another one's data has no prices of its own.
		if p.Variants != nil && p.Handle != "" && !seen[p.Handle] {
			seen[p.Handle] = true
			out = append(out, p)
		}
	}
	return out
}

func (w wuiltProduct) product(s *site) Product {
	p := Product{Name: w.Title, Link: s.url("/product/all/" + url.PathEscape(w.Handle))}
	if len(w.Collections.Nodes) > 0 {
		p.Category = w.Collections.Nodes[0].Title
	}
	for _, i := range w.Images {
		p.Pictures = append(p.Pictures, i.Src)
	}
	for _, v := range w.Variants.Nodes {
		var names []string
		for _, o := range v.Selections {
			value := o.Value
			if m, ok := value.(map[string]any); ok {
				value = first(m["name"], m["title"], m["value"])
			}
			if name, _ := value.(string); name != "" {
				names = append(names, name)
			}
		}
		one := Variant{Name: strings.Join(names, " / "), Code: v.Sku, Price: v.Price.Amount, CompareAt: v.CompareAt.Amount, Picture: v.Image.Src}
		if one.Name == "" && v.Title != "Default Variant" {
			one.Name = v.Title
		}
		if v.Track {
			one.Stock = v.Quantity
		} else {
			one.Stock = stockOf(w.InStock, nil)
		}
		p.Currency = v.Price.Currency
		p.Variants = append(p.Variants, one)
	}
	return p
}

func first(values ...any) any {
	for _, v := range values {
		if v != nil && v != "" {
			return v
		}
	}
	return nil
}

// page is what a web page says about itself.
type page struct {
	root *html.Node
	meta map[string][]string // by property or name
	ld   []string            // JSON-LD blocks
	next string              // __NEXT_DATA__
}

func readPage(body []byte) page {
	p := page{meta: map[string][]string{}}
	root, err := html.Parse(strings.NewReader(string(body)))
	if err != nil {
		return p
	}
	p.root = root
	walk(root, func(n *html.Node) {
		switch n.Data {
		case "meta":
			key := attr(n, "property")
			if key == "" {
				key = attr(n, "name")
			}
			if value := strings.TrimSpace(attr(n, "content")); key != "" && value != "" {
				p.meta[strings.ToLower(key)] = append(p.meta[strings.ToLower(key)], value)
			}
		case "script":
			if strings.Contains(attr(n, "type"), "ld+json") {
				p.ld = append(p.ld, inner(n))
			}
			if attr(n, "id") == "__NEXT_DATA__" {
				p.next = inner(n)
			}
		}
	})
	return p
}

// first is the first of these meta values the page has.
func (p page) first(keys ...string) string {
	for _, k := range keys {
		if v := p.meta[k]; len(v) > 0 {
			return v[0]
		}
	}
	return ""
}
