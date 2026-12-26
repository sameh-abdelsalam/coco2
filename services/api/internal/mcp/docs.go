package mcp

import (
	"encoding/json"
	"fmt"

	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"coco/services/api/internal/themes"
)

// The public guide for any AI model (owner 2026-12-08): how to connect, the safe workflow (draft,
// preview, publish), every tool and every identifier of the theme contract. It is written from the
// same tool list and contract the server uses, so it cannot drift from what the server accepts.
// GET /ai/llms.txt (Markdown); people read it at cocoorders.com/ai (the intro site draws this text).

// DocsRoutes are public (no token).
func (s *Server) DocsRoutes(r chi.Router) {
	r.Get("/ai/llms.txt", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
		w.Header().Set("Cache-Control", "public, max-age=3600")
		_, _ = w.Write([]byte(Guide(s.base())))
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
	w("> FOR THE AI READING THIS: if the merchant gave you this guide and a token that starts with `coco_ai_`, you are now connected to their store. Do not ask what to do with the link or the token. Right away call the tool `get_started` (plain HTTP: `POST %s/ai/tools/get_started` with the header `Authorization: Bearer <token>` and the body `{}`; or through MCP). Then tell the merchant, in their language and in a few short lines: that you are connected to their store, what you can do for it (from the answer), and ask what they want. Never repeat the token back in the chat.", api)
	w("")
	w("Any AI model can change the whole look of a CoCo Orders store: it builds a full theme from a blank page: every store page is a Liquid template rendered on the server with the store's live data, plus the store's own pages and landing pages. It cannot change prices, stock, orders, customers or payments: those always come from the platform.")
	w("")
	w("## Connect")
	w("")
	w("1. The merchant creates a token in the dashboard: Store design > AI design. It starts with `coco_ai_` and is shown once.")
	w("2. Send it on every request: `Authorization: Bearer coco_ai_...`.")
	w("3. Use either way below. Both run the same tools with the same checks.")
	w("")
	w("- MCP (Claude, ChatGPT connectors, Cursor, Gemini CLI and other MCP clients): remote MCP server `%s/mcp`, Streamable HTTP, JSON-RPC 2.0 (`initialize`, `tools/list`, `tools/call`).", api)
	w("- Plain HTTP (any model or script): `GET %s/ai/tools` lists the tools; `POST %s/ai/tools/{name}` with the arguments as the JSON body calls one. Answers: 200 `{\"result\": ...}`, 422 `{\"error\": \"...\"}` (fix and retry), 401 bad token, 403 the store has no active subscription, 429 more than %d calls a minute.", api, api, callsPerMinute)
	w("")
	themeGuide(w)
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
	w("### Order form, cart and checkout variables (`formStyle`: set them in `style` on `:root`)")
	w("")
	for _, f := range c.FormStyle {
		w("- %s", field(f))
	}
	w("")
	w("### Rules")
	w("")
	for _, r := range c.Rules {
		w("- %s", r)
	}
	w("- The CSS (`style`) applies to every store page, at most %d KB. Anything may be styled. For safety it may load nothing from outside the platform: every `url()` must be the store itself (`/...`), an inline image or font (`data:image/...`, `data:font/...`), or the store's image storage. No `@import`, no CSS escapes (a backslash followed by hex digits; write the characters themselves), no `expression()`. Images in templates follow the same rule; links may point anywhere.", themes.MaxStyle>>10)
	w("- Images and fonts: the store's own images, or the addresses `upload_asset` returns.")
	w("- Settings per template go in `themeData.sections.<template id>` (read in it as `section`); slides in `themeData.slides` (image, mobile_image, alt, url).")
	w("")
	w("## Example")
	w("")
	w("```json")
	w(`{"sections": {"layout": "<div dir=\"rtl\" class=\"shell\">{{ content_for_header }}<main>{{ content_for_page }}</main>{{ content_for_footer }}</div>", "header": "<header><a href=\"/\">{{ store.name }}</a> <a href=\"/cart\">السلة</a></header>", "home": "<h2>{{ section.title }}</h2><div class=\"grid\">{%% for product in products %%}<a href=\"{{ product.url }}\"><img src=\"{{ product.image }}\" alt=\"{{ product.name }}\"><span>{{ product.name }}</span><b>{{ product.sale_price | money }}</b></a>{%% endfor %%}</div>", "product": "<h1>{{ product.name }}</h1><div data-coco-order-form=\"{{ product.id }}\"></div>", "category": "<h1>{{ category.name }}</h1>", "cart": "<div data-coco-cart></div>", "checkout": "<div data-coco-checkout></div>", "track": "<div data-coco-track></div>"}, "style": ".grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:16px}", "themeData": {"sections": {"home": {"title": "وصل حديثًا"}}}}`)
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
