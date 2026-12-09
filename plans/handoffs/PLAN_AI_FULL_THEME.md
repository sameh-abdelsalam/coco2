# PLAN: AI builds a full store theme from a blank page

Owner decisions (2026-12-09):
- Built-in store design is locked (no merchant, no AI edits it), documented, and is what the whole store shows when a theme fails.
- A theme is built from scratch by the AI: every store page, no exceptions to the look.
- Order math, payment and order confirmation stay platform-run; the theme places and styles them (same as `data-coco-order-form` in landing pages).
- Fonts free choice, checked for safety (real font file, size cap, stored on the store's storage, no outside loads).
- Images uploaded to the store's storage, never hot-linked. Any image the design needs, not only product photos (owner, 2026-12-09: free, safety first).
- Theme fallback message (owner, 2026-12-09): when a live theme breaks, the merchant gets a WhatsApp template from the platform number (new Meta template, sent only after Meta approves it).
- Design-taste guide (own wording, ideas from Anthropic frontend-design, UI/UX Pro Max, Hallmark, Impeccable, deslop; licences checked) sent to every connected AI in `/ai/llms.txt` and `get_theme_contract`, plus Egypt rules: RTL, Arabic fonts, mobile first.
- All or nothing (owner, 2026-12-09): a theme with any page that fails its checks or its render is never published; the whole built-in design stays shown. If a published theme fails at run time, the whole store shows the built-in design, never a mix.
- The AI saves drafts, publishes and rolls back itself. After every save it gives the merchant the preview link at once and asks: publish, change more, or go back. Replies to the merchant short and simple.
- On first connect the AI tells the merchant what it can do (build a theme, add pages, landing pages, change any part); while working it suggests features the merchant may not know.
- Both connections stay (MCP for ChatGPT/Claude apps, REST `/ai/tools` for coding agents). Dashboard shows one link + token, and two choices with one plain line each.

Today (code read 2026-12-09):
- `services/api/internal/themes/`: Liquid sections for home, product top/after/bottom, category top/bottom, landing pages; one CSS (`MaxStyle` 400 KB, `css.go` blocks outside `url()`); drafts, preview 24h, publish, history, rollback.
- `apps/storefront` (React) renders header, footer, cart, checkout, track itself; theme only in `ThemedHome`, `PageSlots`, `ThemeStyle`.
- MCP tools `services/api/internal/mcp/`; dashboard card `settings/AiToolsCard.tsx`.

Design (unit 1, approved by the owner 2026-12-09):
- Two modes only: built-in (locked React store, no CSS or sections over it) or a full theme. The current add-on sections and CSS-over-built-in hooks are removed (no users yet, nothing to move).
- Full theme = templates `layout` (holds `{{ content_for_page }}`), `header`, `footer`, pages `home`, `product`, `category`, `products`, `search`, `cart`, `checkout`, `track`, `not_found`; one CSS; `themeData`. Required: `layout`, `home`, `product`, `category`, `cart`, `checkout`, `track`.
- Own pages (owner, 2026-12-09, "everything"): the AI adds, edits and deletes any page of its own at `<store>/<slug>` (about, contact, policies, FAQ, any page), each through the theme's layout, and edits the menus that link to them. Store data (products, prices, stock, orders, customers, payments) stays out of the theme.
- Landing pages (owner, 2026-12-09): same rules: draft, checks with a test render, publish refused on any problem, preview link after every save, the AI publishes and rolls back, and a page that fails at run time is not shown (its link shows the built-in product page).
- Platform blocks the theme must place (checked): `cart` page `data-coco-cart`, `checkout` page `data-coco-checkout`, `track` page `data-coco-track`, `product` page `data-coco-add-to-cart` or `data-coco-order-form`. Drawn and run by the platform, styled through `[data-coco-part=...]`.
- Scripts (owner, 2026-12-09): only for animation and motion, never on cart, checkout, track or the order form. Raw JS cannot be held to "animation only", so the theme writes no script: the platform ships a motion engine (entrance, scroll reveal, parallax, stagger, hover, counters, marquee, timelines) driven by `data-coco-animate*` attributes, off inside the platform blocks and on the sensitive pages, honoring reduced motion. Postponed by the owner 2026-12-09.
- No scripts stay (only limit; customer data on checkout). Interaction through platform actions: today add-to-cart, buy-now, quick-view, variant, tabs, carousel, countdown; added: menu, accordion, gallery, search, cart count.
- Checks on save: parse, safety, required pages and blocks, and a test render of every page with the store's real data (one product, one category). Any failure: draft saved with the exact list of problems, publish refused. Publish runs the same checks again.
- Run time: a page that fails to render marks the theme broken; the whole store shows the built-in design (never a mix) and the merchant gets `notify`; fixed by a new publish or a rollback.
- AI tools: `save_theme` (draft, returns `previewUrl` and `problems`), `publish_theme`, `rollback_theme`, `upload_asset`, `get_started` (what the AI can do and a list of suggestions). The tool results carry the exact next line for the merchant: preview link and «انشر / عدّل / ارجع».
- Docs to the AI: on connect call `get_started` and tell the merchant in short simple lines what it can do; after each save send the link and ask; suggest one unused feature when it fits; design-taste guide.

Units:
1. [x] Design doc of the full-theme contract: page templates `layout`, `header`, `footer`, `home`, `product`, `category`, `products`, `cart`, `checkout`, `track`, `not_found`; platform blocks (`order-form`, `cart-lines`, `checkout-form`, `track-form`, `add-to-cart`) with their style hooks; per-page fallback. Owner approves.
2. [x] API (full-theme pages, own and landing pages in the layout, publish refused on any problem, run-time fallback, GET /storefront/page, MCP: get_started, rollback_design, rollback_page, sayToMerchant, problems): store full-theme templates in the design (draft/publish/history unchanged), render per page server side, fallback on missing/failed page. Tests.
3. [x] Storefront (`FullThemePage`, `koko/full-theme.ts`, `/search` route, built-in locked: ThemedHome, PageSlots, ThemeStyle removed; server add-on sections removed: /home, /sections, /theme, SectionOrder, AddOnSections, PageSections, list_all_pages rewritten; contract lists the full-theme templates): when a page template exists, show the rendered page and mount the platform blocks into it; else the locked built-in page.
4. [x] Assets (done: `uploads/assets.go` FromURL with `webhooks.PublicTransport`, MCP `upload_asset`, sweep keeps assets used by drafts, history and pages; CSS already allows the image storage): `upload_asset` tool (image, font) with checks (type sniff, font parse, size caps), served from store storage; CSS `url()` allows them.
5. [ ] Design-taste guide in `docs.go` and the contract: nearly every useful rule of the five skills (owner: take all the good and needed ones), own wording, licences checked; Egypt rules; a section "copy a design from an image" (merchant sends a picture in chat; read layout, colors, type, spacing, then build). No server screenshot tool (owner, 2026-12-09).
6. [ ] Dashboard `AiToolsCard`: one link + token, two choices with plain copy.
7. [ ] Docs: `docs/02`, `docs/04`, `docs/07`, `PROJECT_MAP.md`; built-in design documented as locked.

Progress log:
- 2026-12-09: plan written; C: cleaned (Go/npm caches, 24.5 GB free).
- 2026-12-09: unit 2 part 1: `themes/full.go`, `storefront/page.go`, migration 0091 `broken_at`, publish check (`Problems`), `main` kept by Clean; tests green (themes, storefront, mcp). Not committed.
- 2026-12-09: unit 2 part 2: own/landing pages in the layout (`renderOwnPage`, `CheckPage`), page publish check, MCP `theme_tools.go`; unit tests green, DB tests running. Not committed.
- 2026-12-09: unit 3 part 1: store shows full-theme pages and mounts cart, checkout, track, order form; tsc, vitest 9/9, build green. Not committed.
- 2026-12-09: theme links use the active own domain (`themeBindings` via `StoreLink`). Not committed.
- 2026-12-09: template `cocoorders_theme_fallback` sent to Meta (new number WABA 29279970438362663: id 1520552559931483; 015 number WABA 1656294519294879: id 1935977544447905; both PENDING); add-on sections removed on the server, DB tests rewritten for full themes; unit tests green, DB run in background. Not committed.
- 2026-12-09: unit 4: upload_asset by link (JPG PNG GIF WebP 5 MB 4000 px, WOFF2 WOFF TTF OTF 2 MB, SVG refused, public https only); unit tests green. Local DB tests cannot connect (Windows shared memory error 487), left to CI. Not committed.
