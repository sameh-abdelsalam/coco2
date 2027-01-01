# Launch check (owner, 2026-12-30)

Goal: every part of the platform read line by line, tested from every side and fixed at its root (no patches), documents
rewritten where they are wrong, server clean. Owner 2026-12-30: no «ready / not ready» on the way, keep going until it
really is ready at the highest grade; then say plainly what depends on him.

Rules: findings go to `docs/17` (date 2026-12-30) with the fix and its test; one pull request per stage; tests on GitHub;
heavy load only on GitHub machines or, at a quiet hour with a stop limit, on the server's staging copy, never on the live
site; nothing is deleted for good without the owner's yes to that item.

Stages (sizes are lines of code)
- [ ] 0. Server: updates, restart 04:15 of 2026-12-31, monitor and backup scripts (PR 274), restore test.
- [x] 1. Money and orders: `orders` 11,500, `returns`, `collections`, `pricing`, `discounts`, `damaged`, `customers`, `numbers`.
- [x] 2. Doors and secrets: `auth`, `managerauth`, `team`, `platformadmin`, `storekeys`, `captcha`, `uploads`, `platform`, `db`, `config`, `mcp`.
- [x] 3. The store: `storefront`, `themes`, `catalog`, `carts`, `seo`, `oldlinks`, `domains`, `msglinks`, `newsletter`; `apps/storefront`.
- [x] 4. Outside services: `metachannels`, `whatsapp`, `platformwa`, `ads`, `carriers`, `webhooks`, `integrations`, `events`, `notify`, `mail`.
- [x] 5. Platform money: `billing`, `paydevices`, `paypage`, `reports`, `storeimport`, `importtemplates`, `settings`, `attention`; `cmd`.
- [x] 6. Dashboard: `src/lib` 11,200, `src/components` 35,800, `platform-admin`; phone and computer sizes, dark and light.
- [x] 7. Intro site, CoCo Pay, `deploy`, `tools`, workflows.
- [ ] 8. Whole-platform tests on the final version: CI, E2E, attack, no-downtime, crowd, faults, 4 hours, deep checks;
      a merchant's and a buyer's whole journey on staging; the staging copy's own limit on the real server.
- [ ] 9. Docs 01 to 18, `PROJECT_MAP.md` and `CLAUDE.md` against the code (done, PR 282 live); clean branches, worktrees, server leftovers.
- [ ] 10. Again from what stage 8 and 9 found, until nothing is left in our hands; then what depends on the owner.

## Progress log
- 2026-12-30: plan made. Stage 0 started: backup taken, 16 updates being installed, restart set for 04:15.
- 2026-12-30: PR 274 merged (e0ee863a). Stage 1 read whole (all eight packages); fixes on `fix/launch-1-orders`, listed in `docs/17`.
- 2026-12-30: stage 1 review findings fixed (migration 0136, PR 275). Stage 2 read whole, fixes on `fix/launch-2-signin` (on top of 275). For stage 3: `SavePage` changes the slug, title, description and product of a published page at once; keep them in the draft until publishing (API, preview, dashboard form, AI tool).
- 2026-12-30: PR 275 green and merged (0ac57cde). Stage 3 on `fix/launch-3-store`: Go packages read whole; fixes: page details in the draft (`0137`), theme and search prices, stock kept on a product edit, deleted carts (`0138`). Left: `apps/storefront`. Known limit: a domain another store typed first and never proved stays taken until support removes it.
- 2026-12-30: `apps/storefront` read whole, its fixes in PR 277 (rows in `docs/17`). PR 276 test repaired (eaecb63d). Next: CI and review of 276, merge, then 277, then stage 4.
- 2026-12-30: PR 276 reviewed, green, merged (c922bb8f), live check running. PR 277: review finding and one test repaired. Stage 4 reading begins.
- 2026-12-30: PR 276 live, smoke fail=0. PR 277 green, merged (daa8e6ef), live check running. Stage 4 read whole; fixes and tests on `fix/launch-4-services`, listed in `docs/17`. Next: its CI and review, then stage 5.
- 2026-12-30: PR 277 live. PR 278 reviewed (4 findings fixed, fbac7ef4), CI running. Stage 5 read whole; fixes and tests on `fix/launch-5-money` (on top of 278), listed in `docs/17`. Next: CI and merge of 278, then stage 5's; stage 6 reading.
- 2026-12-30: PR 278 live (ae8960f8, smoke fail=0). PR 279 green, merged (61652816), live check running. Stage 6 read whole (every dashboard file), fixes and tests in PR 280 (table in `docs/17`). Next: its CI and `/code-review`, merge, live check, staging update, then stage 7.
- 2026-12-30: PR 279 live (smoke fail=0). PR 280: `go vet` failure repaired (850fd8db), CI running. Stage 7 read whole; fixes on `fix/launch-7-sites` (on top of 280), table in `docs/17`. Next: merge 280, live check, then stage 7 CI and review.
- 2026-12-30: stage 6 merged (PR 280, 8495294d), live check running. Stage 7 (PR 281) reviewed, CI running. Stage 8 runs started on it: attack 52792070696, no downtime 52792076249, deep checks 52792081767, load 52792087254, real life 52792095405. Stage 9 on `fix/launch-9-docs` (on top of 281): documents read against the code, migration `0139`. Next: merge 281, then 9.
