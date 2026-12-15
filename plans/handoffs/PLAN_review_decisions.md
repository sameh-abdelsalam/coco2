# PLAN: the review's open decisions (2026-12-15)

Owner, 2026-12-15: decide what is right for every open decision, comfortable and flexible for the
merchant and right for the platform. Worktree `D:/koko-wt-decisions`, branch
`review/decisions-2026-12-15`, on top of `review/full-2026-12-14` (PR 213, merged first).

| Finding | Decision | State |
|---|---|---|
| F-027 | A refund takes back only its own payment's unused time | done in code |
| F-434, F-1019 | Phone key opens only what the app uses; stops on sign-out or 60 silent days | done in code |
| F-334 | AI key: publish or drafts only; stops after 90 days unused; 10 a store | done in code |
| F-411 | An attempt is kept before the company is called; a lost answer asks the merchant first | done in code |
| F-1018 | Etisalat and Orange receipts accepted and matched as wallets | done in code |
| F-1111, F-1116 | Whole release goes back together; a backup before each switch | done, live (the backup before release ran 2026-12-15) |
| F-1120 | Hourly backup; point-in-time restore later, with the second server | done, installed 2026-12-15 |
| F-1135 | Business ids out of the docs (kept in `.access/IDS.md`); history not rewritten, they are no secrets | done |
| F-1017 | Android id `com.cocoorders.coco_pay` | done |
| F-916 | Store reads products page by page | open, its own stage after this one |
| F-1136 | One server until real stores come; second server is the owner's cost decision | waits for owner |
| F-1016 | Play release key and Google Play account | waits for owner |

## Progress log
- 2026-12-15: everything marked done above written with tests; /code-review: 5 findings fixed; CI green.
- 2026-12-15: owner said publish both. Backup taken and read back; #213 merged and live (`4e9d8318`, smoke green). Next: deep checks on #214, merge, live check, then `install-ops.sh` with the owner's word.
- 2026-12-15: #214 live (`9ddb00e2`, smoke green, migrations 0121, the backup before release ran). `install-ops.sh` run with the owner's yes: hourly timer, a backup checked and copied to R2. Left: F-916 (its own plan), F-1136 and F-1016 wait for the owner.
