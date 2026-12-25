# Plan: products import (link + our Excel) and merchant onboarding (owner, 2026-12-25)

Two features, each shipped and checked alone. Stage done = review + green CI + docs + live check.

## Decisions
- Import has two ways only: OUR Excel template (.xlsx, exactly the fields of the manual add-product page, no column mapping, another file refused) and the old store's link.
- Link: `POST /admin/store-import {url, platform?, task?}` -> `{platform, label, url, products, todo}`. Stateless: the browser walks `todo`, shows progress, the merchant reviews, then the existing save path runs (category, picture copy, product, old link). No table. Running it again skips names already in the store.
- Bot checks are never bypassed; an honest User-Agent; public addresses only.
- What a site does not publish is asked once, never guessed: exchange rate when prices are not EGP, stock when the site hides it.

## Real stores checked 2026-12-25 (read only)
| Platform | Source | Variants | Stock |
|---|---|---|---|
| Shopify | Storefront GraphQL without a token (`/products.json` answers a bot check) | yes | in or out only |
| WooCommerce | `/wp-json/wc/store/v1/products` + `type=variation&parent=` | yes | in or out only |
| YouCan | `/api/products?include=variants,categories,images` | yes | no |
| Zid | `/api/v1/products` + `/api/v1/products/{id}` | yes | yes |
| Wuilt | `/shop?page=N` page data + product page description | yes | yes |
| Easy Orders | sitemap + page data (`__NEXT_DATA__`) | yes | yes |
| Odoo | sitemap + microdata | yes (attributes) | no |
| Salla, others | sitemap + search data (JSON-LD, Open Graph) | if published | in or out only |

## Stages
- [ ] 1. Server reader `internal/storeimport` + tests, route, permission, docs
- [ ] 2. Dashboard: Excel template = manual form; import window with the two ways; tests
- [ ] 3. Review, CI, deploy, real stores of every platform on staging, attacks (private addresses, huge pages, loops)
- [ ] 4. Onboarding: steps, saved state, first after sign-up, floating button, "do not show again"
- [ ] 5. Review, CI, deploy, fierce tests, docs and map, clean up

## Progress log
- 2026-12-25: 11 platforms probed on real stores; plan written; branch `feat/store-import`, worktree `D:/koko-wt-import`.
- 2026-12-25: stages 1 and 2 written with docs and tests; CI not run yet.
- 2026-12-25: stage 4 written in `D:/koko-wt-setup`, branch `feat/onboarding` (on top of `feat/store-import`), with tests and docs.
- 2026-12-25: stage 1 and 2 live (PR 251). Read 26 real stores through staging: Shopify, WooCommerce, Zid, Easy Orders, Wuilt, Odoo, OpenCart good; fixes for a large Salla list, YouCan limit, www, PrestaShop links, a host with a dead address (branch `fix/import-real-stores`).
- 2026-12-25: Easy Orders stores without a sitemap (owner tried one) are read from the platform own product list (`easyorders.go`); AVIF and GIF pictures copied.
- 2026-12-25: PR 253 live. Easy Orders stopped a page-by-page reading after 72 of 220 products: the whole product now comes from its list (branch `fix/import-easy-list`); PrestaShop pages came back empty for an Accept with "json" in it.
