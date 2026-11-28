# Plan: ready themes in the merchant's hands (2026-11-28)

> **Status:** Cancelled 2026-11-28 by the owner: the bought themes are not used. koko builds its own fixed Liquid template from the current store home instead.
> Follows the themes core (done 2026-11-28, `internal/themes`, see `docs/07_CURRENT_STATE.md`).

## Goal

The merchant opens Settings > ستايل المتجر, sees the ready themes with a preview picture, picks
one, edits its texts, colors and slides, and the store shows it at once.

## Steps

1. Converter `tools/themes/convert.mjs`: reads `themes-bundle/themes/<slug>/next-data.json` and writes
   one small file per theme `services/api/internal/themes/catalog/<slug>.json` (sections, CSS,
   default theme settings, name, category, thumb). Inline handlers become `data-koko-*` actions
   where possible; the theme stays "trusted" (koko-vetted).
2. Images: every image address on the other platform's servers is copied to koko's R2 and
   replaced, and every trace of the other platform is removed (owner decision, S3b). First batch:
   5 themes from different categories.
3. API: `GET /admin/themes` (the catalog with thumbs), `POST /admin/theme/apply {slug}` (copies the
   theme into the store design as trusted, keeps the merchant's own settings).
4. Dashboard: theme picker in Settings > ستايل المتجر, and the theme settings editor (texts,
   colors, slides) on `PUT /admin/theme`.
5. Tests, docs, PR, merge, deploy.

## Progress log (updated after every step; read this first when resuming)

- 2026-11-28: plan written. Next: step 1 (converter) on 5 themes.
- 2026-11-28: found that each theme's CSS is not in the bundle: `page.html` links
  `https://files.easy-orders.net/<id>style.css` (and the thumbs and images are there too). Importing
  needs downloading those files from files.easy-orders.net and moving them to R2. WAITING for the
  owner's explicit yes to download them (download rule). Chosen first 5: avyro-elite (fashion),
  blast-gamers (electronics), convert-perfumes (perfumes), elite-furniture (furniture),
  prime-foods (food).
- 2026-11-28: the owner looked through all 144 themes in a local preview and dropped them (not
  good enough). Decision: one koko template, fixed, written in Liquid, made from the current store
  home (`apps/storefront`). This plan ends here; nothing was imported or downloaded.
