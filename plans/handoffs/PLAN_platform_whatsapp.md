# PLAN_platform_whatsapp: sign-up by WhatsApp code, subscription messages (owner 2026-12-08)

Worktree D:/koko-wt/platform-wa, branch platform/wa-signup. Lane in NOW.md.

## Meta (done 2026-12-08)
- WABA "CoCo Orders" 1656294519294879, number +20 1554640730 (phone id 1575173262340062), Cloud API, CONNECTED, TIER_250, app subscribed.
- Server env: PLATFORM_WA_WABA_ID, PLATFORM_WA_PHONE_ID, PLATFORM_WA_PIN; sends with META_SYSTEM_TOKEN.
- Templates (ar): coco_sub_pay_reminder {{1}} name {{2}} store + URL button; coco_sub_paid DOCUMENT header (invoice PDF) {{1}} store {{2}} until {{3}} amount; coco_sub_ending {{1}} store {{2}} date + URL; coco_sub_ended {{1}} store {{2}} date + URL. All PENDING.
- coco_signup_code (AUTHENTICATION, copy code, 10 min): refused "no permission" on the new account; retry after Meta's account review (up to 24h).

## Design (owner decisions marked)
- Sign-up: mobile required (`isEgyptMobile`), email required (contact, invoices, EasyKash; owner 2026-12-08); 6-digit code by WhatsApp (coco_signup_code). Owner 2026-12-08.
- Reminders: "ending" 7 days and 1 day before paid_until; "ended" on the day. Owner 2026-12-08.
- Pay reminder: a pending subscription payment left unpaid (window per method, `billing/window.go`).
- Paid: on MarkPaid, invoice PDF + coco_sub_paid.
- Login by mobile only; email is contact only (owner 2026-12-08).
- Password reset code by WhatsApp (owner 2026-12-08).
- Employees also sign in by mobile (owner 2026-12-08).
- Invoice: subscription details only, no company data (owner 2026-12-08).
- Open: E2E (`e2e/tests/lib.ts`, runs on every PR) reads the sign-up code from mail; needs a WhatsApp capture (fake Graph URL by env) before the PR.

## Units
- [x] U1 `internal/platformwa`: send template (text params, URL, document link), config from env, test.
- [x] U2 migration 0077: users.phone (unique, E.164), email nullable; store + signup by phone, code by WhatsApp.
- [x] U3 login and reset by phone. Team members on mobile too; owner mobile not editable in team.
- [x] U4 dashboard SignUpPage, SignInPage, reset (shared form pieces).
- [x] U5 invoice PDF + paid message; reminders worker (7d, 1d, ended, pay reminder), sent-once table.
- [ ] U6 docs 02/03/04/07/09/15, PROJECT_MAP, tests, /code-review, PR.

## Progress log
- 2026-12-08: Meta setup done (above); plan written.
- 2026-12-08: U1-U4 done (uncommitted). API: phone sign-in, sign-up, reset, team, all Go test callers updated, auth tests green (pg tests CI only). Dashboard: sign-up (phone + email), sign-in, reset, team, profile, account cards; tsc + vitest green. Next: E2E capture, then U5.
- 2026-12-08: U5 done (link not PDF, owner): Paid message, invoice print, reminders worker + test; templates renamed cocoorders_plan_* after owner deleted old ones; E2E fake graph; docs. Next: PR when owner asks; signup template after Meta review.
