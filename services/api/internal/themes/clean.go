package themes

import (
	"regexp"
	"strings"
	"sync"

	xhtml "golang.org/x/net/html"

	"github.com/microcosm-cc/bluemonday"
)

// Clean keeps only safe HTML in a section written by the merchant or an AI tool (audit A63). The
// check before saving (Check) is a short block list that encoded forms slip past, and the result
// is placed in the customer's page as HTML; this allow list runs on the rendered HTML, so whatever
// the template does, no script, event handler, form or javascript: link reaches the page. The
// bought themes are drawn by the store app itself, not through these templates.
func Clean(html string) string {
	return localMedia(cleanPolicy().Sanitize(html))
}

// localMedia drops image addresses outside the platform (src, srcset on img and source): an outside
// image would tell another site every customer's visit. Links (href) may still point anywhere.
func localMedia(src string) string {
	z := xhtml.NewTokenizer(strings.NewReader(src))
	var b strings.Builder
	for {
		tt := z.Next()
		if tt == xhtml.ErrorToken {
			return b.String()
		}
		t := z.Token()
		if (tt == xhtml.StartTagToken || tt == xhtml.SelfClosingTagToken) && t.Data == "a" {
			blank := false
			for _, a := range t.Attr {
				if a.Key == "target" && a.Val == "_blank" {
					blank = true
				}
			}
			if blank {
				found := false
				for i, a := range t.Attr {
					if a.Key == "rel" {
						found = true
						if !strings.Contains(" "+a.Val+" ", " noopener ") {
							t.Attr[i].Val = strings.TrimSpace(a.Val + " noopener noreferrer")
						}
					}
				}
				if !found {
					t.Attr = append(t.Attr, xhtml.Attribute{Key: "rel", Val: "noopener noreferrer"})
				}
			}
		}
		if (tt == xhtml.StartTagToken || tt == xhtml.SelfClosingTagToken) && (t.Data == "img" || t.Data == "source") {
			kept := t.Attr[:0]
			for _, a := range t.Attr {
				if (a.Key == "src" && !cssURLAllowed(strings.TrimSpace(a.Val))) || (a.Key == "srcset" && !srcsetAllowed(a.Val)) {
					continue
				}
				kept = append(kept, a)
			}
			t.Attr = kept
		}
		// An SVG paint server may point only at a fragment of the same page, never outside.
		if tt == xhtml.StartTagToken || tt == xhtml.SelfClosingTagToken {
			kept := t.Attr[:0]
			for _, a := range t.Attr {
				if (a.Key == "fill" || a.Key == "stroke") && !paintAllowed(a.Val) {
					continue
				}
				kept = append(kept, a)
			}
			t.Attr = kept
		}
		b.WriteString(t.String())
	}
}

// paintAllowed keeps a plain color and a same-page fragment paint server (url(#grad)).
func paintAllowed(v string) bool {
	low := strings.ToLower(strings.TrimSpace(v))
	return !strings.Contains(low, "url(") || strings.HasPrefix(low, "url(#")
}

func srcsetAllowed(v string) bool {
	for _, part := range strings.Split(v, ",") {
		if f := strings.Fields(part); len(f) > 0 && !cssURLAllowed(f[0]) {
			return false
		}
	}
	return true
}

var cleanPolicy = sync.OnceValue(func() *bluemonday.Policy {
	p := bluemonday.UGCPolicy()
	p.AllowElements("section", "header", "footer", "nav", "main", "article", "aside", "figure", "figcaption",
		"picture", "source", "button", "label", "small", "mark", "time")
	p.AllowAttrs("class", "id", "title", "role", "dir", "lang", "aria-label", "aria-hidden").Globally()
	// bluemonday drops a bare <main> (no attributes) unless told it may have none.
	p.AllowNoAttrs().OnElements("main")
	p.AllowDataAttributes()
	p.AllowAttrs("style").Globally()
	p.AllowStyles("color", "background-color", "text-align", "font-size", "margin", "padding",
		"width", "height", "max-width", "min-height", "display", "gap", "border", "border-radius", "aspect-ratio",
		"object-fit", "font-weight", "line-height", "flex", "flex-direction", "justify-content", "align-items",
		"grid-template-columns", "opacity", "transform").Globally()
	// An inline background may not load an outside image (the CSS file follows the same rule).
	p.AllowStyles("background", "background-image").MatchingHandler(func(v string) bool { return cssProblem(v) == "" }).Globally()
	// Icons drawn with SVG, without scripts or links (no <script>, <use> or event attributes).
	p.AllowElements("svg", "g", "path", "circle", "rect", "line", "polyline", "polygon", "ellipse")
	p.AllowAttrs("viewbox", "viewBox", "xmlns", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
		"d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2", "points", "transform").OnElements(
		"svg", "g", "path", "circle", "rect", "line", "polyline", "polygon", "ellipse")
	p.AllowAttrs("width", "height").OnElements("svg")
	p.AllowAttrs("srcset", "sizes", "media", "type").OnElements("source", "img")
	// The default keeps an alt of plain letters only, so a name such as «A & B» or «50%» lost it.
	p.AllowAttrs("alt").OnElements("img")
	p.AllowAttrs("loading", "decoding", "width", "height").OnElements("img")
	p.AllowAttrs("type").OnElements("button")
	p.AllowURLSchemes("http", "https", "mailto", "tel")
	p.RequireNoFollowOnLinks(false)
	p.AllowAttrs("target").Matching(regexp.MustCompile(`^_blank$`)).OnElements("a")
	return p
})
