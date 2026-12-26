# AI themes: reviewed, tested, developed, documented (owner, 2026-12-26)

Owner: «راجع واختبر كل شئ وطور نظام الثيمات بالai والتوثيقات».

## Found in the code (2026-12-26)

- A category page filtered the store's newest 48 products, so a category of older products was empty, and no page went past 48.
- «قد يعجبك أيضًا» had the same limit. A theme could not show how many pieces are in the cart.
- The AI got no word on a store that renders but is wrong: dead links, white text on a light theme's order form, a page too wide for a phone, tags the cleaner drops.
- The guide told the AI to suggest customer reviews, and elsewhere that reviews do not exist.
- No end-to-end test of a theme.

## Stages

- [x] 1. Data: category, products and search pages carry their own products with `pagination` and sorting; `related` from the whole category; `data-coco-cart-count`; the starter theme uses them.
- [x] 2. Advice: every `save_design` answers with what is wrong in the rendered pages; guide corrected.
- [x] 3. End-to-end test: connect, save, preview, publish, browse pages, order, go back; docs.
- [ ] 4. Settings the merchant changes without the AI (colors, texts, pictures) from the dashboard. New screens: agree the design with the owner first.

## Progress log

- 2026-12-26: code read, plan written.
- 2026-12-26: stages 1 to 3 written on `feat/ai-themes` in one pull request (the end-to-end test covers all three); review and CI next.
- 2026-12-26: stages 1 to 3 live (PR 267, dafef3c4). Tried on staging with a wood shop theme on a phone size; found and fixed on `fix/ai-themes-trial`: order tracking ignored the theme colors, red and amber texts unreadable on a light theme, repeated advice lines, small category links.
