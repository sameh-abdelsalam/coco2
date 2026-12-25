# PLAN: full platform review and launch readiness (owner, 2026-12-25)

Worktree `D:/koko-wt-launch`, branch `feat/launch-review` (S1). Owner's words: `D:/koko/NOW.md`, lane "Full platform review".
Method: check what earlier reviews proved (docs/17, PRs 205, 222, 225, 227), then only what is open. Each stage: own PR,
CI green, `/code-review` and `/ponytail-review`, docs, live check. No feature or data is deleted; a big design, cost or
data decision goes to the owner first. Every number below is measured, never assumed.

## Measured before (2026-12-25)

| What | Before |
| --- | --- |
| Dashboard first file | 671 KB, 212 KB compressed (`index-*.js`) |
| Store first file | 421 KB, 121 KB compressed, one file |
| Fonts | two files, 157 KB; store and dashboard ask for them only after their code has loaded |
| Server | 6 cores, 12 GB (780 MB used), load 0.24, disk 15% |
| Load test 2026-12-09, 1000 stores, 2M orders | dashboard p50 2.4 s, checkout p95 14 s in the mixed run |

## Stages

- [x] S1 (PR #234, live 2026-12-25) Screen steady: fonts and redraws (the owner's named problem).
- [x] S2 (PR #235) Speed: size of the first files, slow API answers and queries, the load test again.
- [ ] S3 Cache: one map (browser, Cloudflare, API, Redis): what, how long, when dropped; each entry checked in the code.
- [ ] S4 Security: every route against its permission and store, uploads, outgoing requests, secrets, audit trail; `attack.yml` again.
- [ ] S5 Live updates and money: reconnect, lost and repeated events, double submit, retries.
- [ ] S6 Reliability and growth: single points of failure, restore time, second server, what the owner must decide.
- [ ] S7 Code: dead and repeated code, linter in CI, dependencies.
- [ ] S8 Screens: small screens, keyboard, empty and error states.
- [ ] S9 Docs match the code (`docs/14` says fonts are preloaded in the dashboard: they are not) and the final report.

## S1 findings (read in the code)

1. `App.tsx` keys the page by `activePage + location.search`: any change of the address after `?` (opening a chat
   `?c=`, the «الإشعارات» tab, a settings step) destroys the page and builds it again. This is the redraw.
2. Every block inside a page fades in by itself while the page fades in too, so text is drawn at many changing
   opacities on every move.
3. The store shows its page before its font is in, then every line changes.
4. The dashboard asks for its fonts only after its code ran: a longer blank start.
Accept: opening a chat or a tab keeps the same page element; no nested fade while a page enters; fonts asked for by the
HTML itself; the store draws with its font. Checked by a browser test in CI.

## Progress log
- 2026-12-25: plan written from the code and the live server. Next: S1.
- 2026-12-25: S1 merged and live. S2: load test before and after in `docs/17`; reports under a flood still wait for their turn. S3 is PR #236, S4 is PR #237.
