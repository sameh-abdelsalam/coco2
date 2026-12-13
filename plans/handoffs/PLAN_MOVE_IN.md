# Moving a store in without losing search ranking or sales (owner, 2026-12-13)

Worktree `D:/koko-wt-move`, branch `stores/move-in`. Tests only on GitHub.

- [x] 1. Old links (server): table `store_old_links` (0107), package `internal/oldlinks` (`/admin/old-links`), `seo/page.go` answers 301 for an old link, a real 404 for an unknown page, and 301 from the store's platform address and www to its own domain (the dashboard promised it, nothing did it).
- [x] 2. Pictures by address (server): `POST /admin/uploads/fetch` reads a public picture for the browser to resize and upload (public addresses only, size and type checked).
- [x] 3. Certificate before the switch (server): TXT check (`dns-01`) while the old site still works, status `ready`, the store opens the moment the record changes.
- [x] 4. Dashboard: old link and picture columns in the products import, «الروابط القديمة» card in the store settings, the domain steps with the TXT records.
- [ ] 5. Docs (02, 03, 04, 05, 07, PROJECT_MAP), reviews, CI, merge, live check. Then delete this plan.

Decisions: own existing pages win over old links; a target must exist or the answer is 404 (no loops); targets are the store's own pages only; the query (ad tags) is kept; a list of visited missing links is postponed until merchants move.

## Progress log
- 2026-12-13: read the code, design above.
- 2026-12-13: stages 1 to 3 written with tests, pushed for CI; next stage 4 (dashboard).
- 2026-12-13: PR 202; stage 4 and docs written. Next: CI green, `/code-review` and `/ponytail-review`, merge, live check.
