package themes

import (
	"regexp"
	"sync"

	"github.com/microcosm-cc/bluemonday"
)

// Clean keeps only safe HTML in a section written by the merchant or an AI tool (audit A63). The
// check before saving (Check) is a short block list that encoded forms slip past, and the result
// is placed in the customer's page as HTML; this allow list runs on the rendered HTML, so whatever
// the template does, no script, event handler, form or javascript: link reaches the page. The
// bought themes are drawn by the store app itself, not through these templates.
func Clean(html string) string {
	return cleanPolicy().Sanitize(html)
}

var cleanPolicy = sync.OnceValue(func() *bluemonday.Policy {
	p := bluemonday.UGCPolicy()
	p.AllowElements("section", "header", "footer", "nav", "main", "article", "aside", "figure", "figcaption",
		"picture", "source", "button", "label", "small", "mark", "time")
	p.AllowAttrs("class", "id", "title", "role", "dir", "lang", "aria-label", "aria-hidden").Globally()
	p.AllowDataAttributes()
	p.AllowAttrs("style").Globally()
	p.AllowStyles("color", "background-color", "background", "text-align", "font-size", "margin", "padding",
		"width", "height", "max-width", "min-height", "display", "gap", "border", "border-radius", "aspect-ratio",
		"object-fit", "font-weight", "line-height", "flex", "flex-direction", "justify-content", "align-items",
		"grid-template-columns", "opacity", "transform").Globally()
	// Icons drawn with SVG, without scripts or links (no <script>, <use> or event attributes).
	p.AllowElements("svg", "g", "path", "circle", "rect", "line", "polyline", "polygon", "ellipse")
	p.AllowAttrs("viewbox", "viewBox", "xmlns", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
		"d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2", "points", "transform").OnElements(
		"svg", "g", "path", "circle", "rect", "line", "polyline", "polygon", "ellipse")
	p.AllowAttrs("width", "height").OnElements("svg")
	p.AllowAttrs("srcset", "sizes", "media", "type").OnElements("source", "img")
	p.AllowAttrs("loading", "decoding", "width", "height").OnElements("img")
	p.AllowAttrs("type").OnElements("button")
	p.AllowURLSchemes("http", "https", "mailto", "tel")
	p.RequireNoFollowOnLinks(false)
	p.AllowAttrs("target").Matching(regexp.MustCompile(`^_blank$`)).OnElements("a")
	return p
})
