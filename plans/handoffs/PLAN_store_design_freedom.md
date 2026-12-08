# PLAN store design freedom and landing pages

Owner, 2026-12-08: store design moves to the side menu; the merchant (or any AI) edits every part of the
store with full freedom and full safety; landing pages; subdomains and own domains; links.
Worktree `D:/koko-wt/landing`, branch `feat/landing-pages`.

## Safety (never changes)
Templates show data only; prices, stock, cart, payment and orders always from the platform. No script,
no `on...=`, no `javascript:`; actions only through `data-koko-*`. CSS through `cssProblem`. Draft, preview
link, publish, rollback for everything.

## Units
- [x] D1 Side menu «واجهة المتجر» > «تصميم المتجر» (`/design`); settings tab `style` removed, old link redirects.
- [x] D2 Landing pages data: migration `store_pages(tenant_id, id, slug, title, status, sections, draft_sections, seo, updated_at)` + RLS; themes engine renders a page; API owner routes CRUD + draft/publish; storefront `GET /storefront/pages/{slug}` (preview token like home).
- [x] D3 Order form block `data-koko-order-form="{{ product.id }}"`: platform-drawn form (name, phone, governorate, address, variant, quantity) through the normal checkout; quantity offers shown when present.
- [x] D4 MCP tools: list_pages, get_page, save_page (draft + preview link), publish_page, delete_page; docs guide updated.
- [x] D5 Dashboard «صفحات الهبوط» page in the side menu: list, create, preview, publish, copy link; storefront route `/p/<slug>`.
- [ ] D6 More data for every template: real reviews and rating, sold count, shipping price per governorate, active coupons, related products.
- [x] D7 Every store page themeable (product, category, cart look); checkout stays platform-drawn, style-only.
- [x] D8 (code; live after the token) Subdomains `<slug>.cocoorders.com`: wildcard DNS + wildcard certificate (server work, owner told first); own domains already work (`internal/domains`).
- [ ] D9 Tests, docs 02/03/04/07, PROJECT_MAP, /code-review, PR.

## Progress log
- 2026-12-08: D1 done, dashboard typecheck green.
- 2026-12-08: D2-D4 done (API, store /p/<slug>, order form, AI tools); fixes: AI save merges, back to built-in home, add-ons top/bottom keep the built-in home. Full Go suite green. Next: D5 dashboard pages.
- 2026-12-08: owner: no manual section editor in the dashboard (no hide/show/reorder by hand); design changes only through AI. Proposed next: the built-in home as an open official theme the AI edits in place.
- 2026-12-08: D5 done (dashboard landing pages); design history (0088) with preview and restore; add-on slots between built-in blocks and block CSS hooks; preview marked in address and tab; templates get shipping and payments. Left: D6 reviews (no table), D7 product/category pages themeable, D8 subdomains.
- 2026-12-09: D7 done as add-ons (product and category page sections, block hooks); landing pages in sitemap and full page search data. Owner asked: pages on subdomains, everything indexed at the highest quality, AI guide styled like the intro site.
- 2026-12-09: D8 code: store found from <slug>.<BASE_DOMAIN> (storekeys, domains, origins); www/mail/stores reserved; server plugin certbot-dns-cloudflare installed; deploy/ops/add-subdomains.sh waits for the owner's zone-DNS token in .access/cloudflare.env.
