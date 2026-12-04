# PLAN: koko Pay trusted receipts (owner 2026-12-04)

Worktree `D:/koko-wt/pay`, branch `pay/trusted-receipts`. Lane in `D:/koko/NOW.md`.

## Design (agreed with the owner)
- Template reads a message only when its whole wording matches the sample: non-digit words, `likeness >= 0.75` (`sameWording`), then the anchors read amount, phone, reference.
- "Not a transfer message" saves an ignore template (`ReceiptTemplate.skip`); the same wording is dropped silently.
- Phone is required when the message carries one (wallets); InstaPay and bank messages carry none: amount + reference only.
- Marking: pick the sender -> its messages (SMS + waiting notifications) -> pick the transfer message -> tap amount, phone, reference.
- Templates list: edit (mark again) and delete (confirm).
- Trust: the template keeps the SMS network message center (`center`) of its sample; an SMS through another center is `suspect`. The API saves it, never auto-confirms with it (migration 0058 `incoming_transfers.suspect`, `matchTransfers` skips it); the same receipt from a trusted source clears it. Notifications are trusted by package name. No balance check (owner: would worry merchants).
- Check-in every 15 min (receipts and reconnect still send at once); dashboard online window 20 min; transfers screen refresh 15 s.

## Units
- [x] U01 Kotlin passes the SMS center (SmsReceiver Inbox, MainActivity.smsFrom); `SmsMessage.center`.
- [x] U02 `receipt_template.dart`: wordsOf, likeness, fits, skip, matchWith, phone required, center.
- [x] U03 `receipts.dart` Receipt.suspect, Unread.center/source; `background.dart` `_take`, sends `suspect`, 15 min.
- [x] U04 Dashboard online window 20 min (`pay-gateway-api.ts`, `team-api.ts`); transfers screen 15 s + suspect label.
- [x] U05 API: migration 0058, IncomingTransfer.Suspect, insert/upsert, list, match skip; test `TestSuspectTransferNeverMatches`.
- [x] U06 Run the API test with the local DB (`tools/testdb.sh`).
- [x] U07 `mark_screen.dart`: sender first, its messages, taps amount -> phone -> reference, pass `center`; "not a transfer message" button.
- [x] U08 Templates list screen (edit/delete) from Settings and Home.
- [x] U09 Fix `test/template_test.dart` (fromTaps needs the phone index) + tests: balance/offer not read, skip, phone required, InstaPay without phone.
- [x] U10 `flutter analyze`, `flutter test`; docs (`docs/07_CURRENT_STATE.md`, app README, PROJECT_MAP if shape changed).

## Progress log
- 2026-12-04: U01-U05 written (uncommitted). orders tests pass but DB tests skipped (no TEST_DATABASE_URL).
- 2026-12-04: U06 orders tests pass on the local DB (TestSuspectTransferNeverMatches ran).
- 2026-12-04: U07 mark_screen rewritten (sender -> messages -> amount, phone, ref; not-a-transfer button; replace for edit).
- 2026-12-04: U08 templates_screen.dart (edit = mark again with replace, delete confirms), opened from Settings and Home.
- 2026-12-04: U09 template_test.dart rewritten (8 cases); flutter analyze clean, flutter test 16 pass.
- 2026-12-04: U10 docs (07 section 6, app README); copy rules clean. Left: ponytail-review, owner trial on a real phone, commit/PR when the owner asks.
- 2026-12-04: review fix: a trusted copy of a suspect receipt is sent again (background.dart _take). analyze + 16 tests pass.
- 2026-12-04: /code-review on PR 47, 6 findings fixed: sameCenter (last 9 digits, empty = unchecked), empty skip fits nothing, likeness allows up to 3 name words per side, removeTemplate by value, receiptTemplates count, outdated label. 19 tests pass.
