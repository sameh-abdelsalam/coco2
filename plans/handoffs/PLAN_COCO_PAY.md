# CoCo Pay on its own server (owner, 2027-01-01)

Owner: «كمل السيرفر وصفحة الدفع وركب الموضوع كامل ف منصتنا وكمان جهزو للعامة», then load tests, quality tests and a production-like run.
The product plan (decisions, screens, matching, API) is `PLAN.md` in `sameh-abdelsalam/coco-pay`. This file: only its place in CoCo Orders.

## Stages

- [x] 1. `internal/cocopay`, the dashboard page, the old reader, page and phone keys removed.
- [x] 2. CI with the real server (`e2e/tests/coco-pay.spec.ts`), review, merge.
- [ ] 3. Server: run `deploy/ops/add-coco-pay.sh`, release, live check, one try on a real store.
- [ ] 4. Release of the app: the owner's Google Play account and signing key; then its link in the phone page (`/pair`).
- [ ] 5. A real phone with a real transfer (owner). Then, with the owner's yes, drop `incoming_transfers` and `pay_devices`.

## Progress log

- 2027-01-01: stage 1 written on `feat/coco-pay-server`.
- 2027-01-01: stage 2: PR 284 merged (9d959250), every check green. Server prepared, `/coco-pay-privacy` in nginx.
