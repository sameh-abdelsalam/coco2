package mcp

import (
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"koko/services/api/internal/themes"
)

// The public guide for any AI model (owner 2026-12-08): how to connect, the safe workflow (draft,
// preview, publish), every tool and every identifier of the theme contract. It is written from the
// same tool list and contract the server uses, so it cannot drift from what the server accepts.
// GET /ai/docs (HTML for people and browsing models) and GET /ai/llms.txt (Markdown for models).

// DocsRoutes are public (no token).
func (s *Server) DocsRoutes(r chi.Router) {
	r.Get("/ai/llms.txt", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
		w.Header().Set("Cache-Control", "public, max-age=3600")
		_, _ = w.Write([]byte(Guide(s.base())))
	})
	r.Get("/ai/docs", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "public, max-age=3600")
		_, _ = w.Write([]byte(guideHTML(Guide(s.base()))))
	})
}

// base is the platform API address the guide shows.
func (s *Server) base() string { return "https://" + s.storeHost + "/api/v1" }

// Guide is the whole guide in Markdown.
func Guide(api string) string {
	var b strings.Builder
	w := func(f string, a ...any) { fmt.Fprintf(&b, f+"\n", a...) }
	w("# CoCo Orders: store design for AI tools")
	w("")
	w("Any AI model can change the whole look of a CoCo Orders store: the CSS styles every page (header, footer, home, categories, product, cart, checkout, order page), and the home page sections are Liquid templates rendered on the server with the store's live data. It cannot change prices, stock, orders, customers or payments: those always come from the platform.")
	w("")
	w("## Connect")
	w("")
	w("1. The merchant creates a token in the dashboard: Settings > store design > AI tools. It starts with `koko_ai_` and is shown once.")
	w("2. Send it on every request: `Authorization: Bearer koko_ai_...`.")
	w("3. Use either way below. Both run the same tools with the same checks.")
	w("")
	w("- MCP (Claude, ChatGPT connectors, Cursor, Gemini CLI and other MCP clients): remote MCP server `%s/mcp`, Streamable HTTP, JSON-RPC 2.0 (`initialize`, `tools/list`, `tools/call`).", api)
	w("- Plain HTTP (any model or script): `GET %s/ai/tools` lists the tools; `POST %s/ai/tools/{name}` with the arguments as the JSON body calls one. Answers: 200 `{\"result\": ...}`, 422 `{\"error\": \"...\"}` (fix and retry), 401 bad token, 403 the store has no active subscription, 429 more than %d calls a minute.", api, api, callsPerMinute)
	w("")
	w("## Safe workflow (always)")
	w("")
	w("1. `get_theme_contract` once, then `get_design` to see the live design and any draft.")
	w("2. Write the templates; use `check_template` on each while working.")
	w("3. `save_design` saves a DRAFT and returns `previewUrl`. Customers keep seeing the live design.")
	w("4. Give the merchant the `previewUrl` (it opens the store with the draft and real data, for %d hours). Change and save again as often as needed; each save replaces the draft and gives a new link.", int(themes.PreviewFor.Hours()))
	w("5. Publish only when the merchant says so: the merchant presses «نشر التصميم» in the dashboard, or asks you and you call `publish_design`. The replaced design is kept; the merchant can go back to it with one click.")
	w("")
	w("## Add to the store or replace its home")
	w("")
	w("- To ADD something (a location card, reviews, a banner) and keep everything the store shows today, use only the add-on sections: `top_template` (above the home), `after_hero_template`, `after_best_sellers_template`, `after_categories_template`, `after_trending_template` (between the built-in blocks) and `bottom_template` (below). The built-in home stays as it is.")
	w("- To CHANGE a built-in block's look or hide it, write CSS for its hook: `[data-koko-block=\"hero\"]`, `best-sellers`, `marquee`, `category-products`, `trending`, `artist`, `partners` (for example `[data-koko-block=\"artist\"] { display: none; }`). The style you send replaces the whole CSS: read it first with get_design, add your change to it and send it all back.")
	w("- Any other section (`slider_template` ... `list_template`) REPLACES the whole built-in home with the theme sections. Do it only when the merchant asks for a new home page.")
	w("- The product page and the category page work the same way: add sections with `product_top_template`, `product_after_details_template`, `product_bottom_template` (`product` is the page's product) and `category_top_template`, `category_bottom_template` (`category` is the page's category); restyle them through `[data-koko-page=\"product_details\"]`, `[data-koko-block=\"product-main\"]`, `product-info`, `related-products`, `category-page`.")
	w("- `save_design` changes only what you send; send an empty template to remove a section.")
	w("")
	w("## Landing pages")
	w("")
	w("A landing page is one Liquid template (body) and its CSS (style) at <store>/p/<slug>, for one product or a campaign. Every global of the contract works in it, plus `page` and, when productId is set, `product`.")
	w("")
	w("1. `list_products` to find the product id, then `save_page` with slug, title, productId, body and style. It is saved as a draft and returns a preview link (24 hours): give it to the merchant.")
	w("2. Put the full order form where you want it: `<div data-koko-order-form=\"{{ product.id }}\"></div>` (choices, quantity, delivery and payment are drawn by the platform; style them with `[data-koko-part=\"order-form\"]`).")
	w("3. Publish only when the merchant says so (`publish_page`, or «نشر» in the dashboard). The replaced version is kept for rollback.")
	w("4. The store header and footer stay around the page; hide them in the page CSS if wanted: `[data-koko-page=\"landing\"] [data-koko-part=\"header\"] { display: none; }`.")
	w("")
	w("## Tools")
	w("")
	for _, t := range tools {
		schema, _ := json.Marshal(t.InputSchema)
		w("### %s", t.Name)
		w("")
		w("%s", t.Description)
		w("")
		w("Arguments (JSON Schema): `%s`", schema)
		w("")
	}
	c := themes.Contract
	w("## Theme contract (version %s)", c.Version)
	w("")
	w("Language: %s. The full contract as JSON: `GET %s/themes/spec` (no token).", c.Language, api)
	w("")
	w("### Sections (keys of `sections` in save_design, rendered in this order)")
	w("")
	for _, s := range c.Sections {
		w("- `%s`: %s Uses: %s.", s.ID, s.Doc, s.Uses)
	}
	w("")
	w("### Global identifiers")
	w("")
	for _, f := range c.Globals {
		w("- %s", field(f))
	}
	for _, o := range c.Objects {
		w("")
		w("### `%s`: %s", o.Name, o.Doc)
		w("")
		for _, f := range o.Fields {
			w("- %s", field(f))
		}
	}
	w("")
	w("### Filters")
	w("")
	for _, f := range c.Filters {
		w("- `%s`: %s", f.Name, f.Doc)
	}
	w("")
	w("### Tags")
	w("")
	w("`%s`", strings.Join(c.Tags, "`, `"))
	w("")
	w("### Platform actions (place them as attributes; the store runs them)")
	w("")
	for _, a := range c.Actions {
		w("- `%s`: %s", a.Attribute, a.Doc)
	}
	w("")
	w("### Rules")
	w("")
	for _, r := range c.Rules {
		w("- %s", r)
	}
	w("- The CSS (`style`) applies to every store page, at most %d KB. Anything may be styled. For safety it may load nothing from outside the platform: every `url()` must be the store itself (`/...`), an inline image or font (`data:image/...`, `data:font/...`), or the store's image storage. No `@import`, no CSS escapes (a backslash followed by hex digits; write the characters themselves), no `expression()`. Images in templates follow the same rule; links may point anywhere.", themes.MaxStyle>>10)
	w("- Upload images in the dashboard (products, categories, slides) and use their addresses.")
	w("- Settings per section go in `themeData.sections.<section id>` (title, subtitle, limit, category, view_all_url); slides in `themeData.slides` (image, mobile_image, alt, url).")
	w("")
	w("## Page hooks for the CSS")
	w("")
	w("- `[data-koko-store]` wraps the whole store; `[data-koko-page=\"<page>\"]` on the same element names the page: `home`, `categories`, `category_products`, `product_details`, `cart`, `checkout`, `order_success`, `not_found`, `landing`.")
	w("- `[data-koko-part=\"header\"]`, `[data-koko-part=\"main\"]`, `[data-koko-part=\"footer\"]`; home sections are `[data-koko-section=\"<section id>\"]` inside `.koko-theme`; a landing page is `.koko-page[data-koko-landing=\"<slug>\"]`.")
	w("- Example: `[data-koko-page=\"product_details\"] [data-koko-part=\"main\"] { background: #111; }`")
	w("- Hooks are added, never renamed or removed. Other class names of the store may change; prefer the hooks.")
	w("")
	w("## Example")
	w("")
	w("```json")
	w(`{"sections": {"home_products_grid_template": "<h2>{{ section.title }}</h2><div class=\"grid\">{%% for product in products %%}<a href=\"{{ product.url }}\"><img src=\"{{ product.image }}\" alt=\"{{ product.name }}\"><span>{{ product.name }}</span><b>{{ product.sale_price | money }}</b></a><button data-koko-add-to-cart=\"{{ product.id }}\">أضف للسلة</button>{%% endfor %%}</div>"}, "style": ".grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:16px}", "themeData": {"sections": {"home_products_grid_template": {"title": "وصل حديثًا", "limit": 12}}}}`)
	w("```")
	return b.String()
}

func field(f themes.Field) string {
	s := fmt.Sprintf("`%s` (%s): %s", f.Name, f.Type, f.Doc)
	if len(f.Aliases) > 0 {
		s += " Also: `" + strings.Join(f.Aliases, "`, `") + "`."
	}
	return s
}

// guideHTML shows the Markdown as a readable page (the text stays exact for models that read HTML).
func guideHTML(md string) string {
	return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
		`<title>CoCo Orders: store design for AI tools</title><link rel="alternate" type="text/markdown" href="llms.txt">` +
		`<style>body{margin:0;background:#fff;color:#333;font:15px/1.7 system-ui,sans-serif}main{max-width:860px;margin:0 auto;padding:24px}` +
		`pre{white-space:pre-wrap;word-wrap:break-word;font:inherit;unicode-bidi:plaintext}</style></head>` +
		`<body><main><pre>` + html.EscapeString(md) + `</pre></main></body></html>`
}
