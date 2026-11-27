# Plan: koko Pay, the automatic payment confirmation app (2026-11-26)

> **Status (checked 2026-11-27):** Built and live (server side since release `f9dd411`; phones are listed and stopped under Payments). Not yet tried end to end on a real phone with real receipts.

Owner decisions (2026-11-26, in chat):
- Flutter, so the same app can later ship on iPhone. Reading SMS and notifications works on Android
  only (iOS allows neither); on iPhone the app is for signing in and following payments, and later
  the dashboard inside the app.
- The app reads both SMS and notifications (Vodafone Cash, InstaPay, bank apps). One transfer seen
  twice (SMS and notification) counts once, by its transaction number.
- Google Play: the dashboard will later move inside the app, which may help the SMS permission
  request; it is not a guarantee, so notifications must work alone.
- Colors and font are the platform's (`CLAUDE.md` section 3): Thmanyah Serif Text, brand `#00A844`,
  page `#E9EDF2`, surfaces white, borders `#C5CED9`, text `#17212F`.
- First screen: sign-in with the same account as the dashboard (`POST /api/v1/auth/login`, email and
  password, JWT). This ties the phone to the store and lets the app compare the phone's numbers with
  the wallet numbers in the store's payment settings.
- After sign-in the app shows the phone's SIM cards; the merchant picks the one that holds the
  wallet number set in the store's payment settings. Many Egyptian SIMs do not store their number,
  so when Android returns none the merchant picks the number from the store's payment numbers.
- Senders: the merchant picks from the inbox who sends the receipts (for example VF-Cash).
- Templates: on a real receipt the merchant marks the amount and the transaction number; the app
  keeps the text around them as the template. A message from that sender that no template reads is
  kept and shown as «مطلوب تحديد النصوص» (in the app and the dashboard) until the merchant marks it.

- Style (owner's references, 2026-11-26): every result, confirmation and choice opens a white sheet
  that slides up from the bottom over a dimmed screen (handle, big round icon, title, short message,
  one dark button), never a dialog or snackbar (`lib/widgets/koko_sheet.dart`). The bottom bar is a
  dark pill floating above the content, the selected tab a white pill (`lib/widgets/floating_nav.dart`).
  Tabs: الرئيسية، التحويلات، الإعدادات.
- Owner's corrections (2026-11-26): the sheet always shows whole on any phone (scroll-controlled,
  clear of the system bar) with full-width buttons; the bottom bar is the platform's floating bar
  style (brand green, 2px dark border, dark shadow) and the selected tab is a white block filling
  its whole share; static text gets tatweel (`lib/text/tatweel.dart`, same rule as the dashboard;
  never on user data or inputs); a top header with search on the right, the platform name «كوكو
  أوردرز» in the middle and the notifications bell on the left; after sign-in the success sheet has
  no button and the app opens by itself.

## Flow

1. The customer is on the store's transfer page (amount, wallet number, transaction number field).
2. The wallet company sends the receipt to the merchant's phone.
3. The app reads it (SMS or notification), applies the sender's template, and sends amount, number,
   sender, SIM and time to the API.
4. The API matches it to the waiting order by transaction number and exact amount (already in
   `internal/orders/transfers.go`) and the store page updates live.

## Phases

- P1 (done 2026-11-26: `flutter analyze` clean, widget tests pass; Flutter SDK at `C:/src/flutter`):
  `apps/koko-pay` with the koko theme, Arabic right to left, sign-in on `/auth/login` and `/auth/me`
  (token in secure storage, restored at start), home (activation steps, empty transfers), transfers
  (empty), settings (account, reading settings marked as next update, sign-out with a confirm sheet).
  Platform folders made with `flutter create --platforms=android,ios`; Android has the internet
  permission and the name "koko Pay". Left: run it on a phone (`flutter run`). Fonts are copied
  into `assets/fonts` (ignored by git like the dashboard's).
- P2 (done 2026-11-26, analyze clean, 5 tests, debug APK builds; not tried on a phone yet): SIM pick
  and sender pick. `MainActivity.kt` (channel "koko/device") lists the SIM cards (READ_PHONE_STATE,
  READ_PHONE_NUMBERS) and the SMS inbox senders with their last message (READ_SMS); permissions via
  `permission_handler`, refused ones explained in a sheet that opens the settings. Wallet numbers
  come from the installed payment apps' `accounts` (`GET /admin/integrations`, no new route).
  `lib/setup/sim_flow.dart`: one sheet per step (SIMs, then the wallet number when the SIM does not
  store it, or a refusal when its number is not a store wallet). `lib/setup/senders_screen.dart`:
  full page, likely wallets first, several senders allowed. Choices are kept on the phone
  (`shared_preferences`, cleared on sign-out) until P3 stores them on the API.
- Intro (done 2026-11-26, tests pass): four screens shown each time the app opens
  (`lib/onboarding/intro_screen.dart`): payment gateways, reading the receipt, instant confirmation,
  security. Illustrations from unDraw (free for commercial use, no credit needed), recolored to
  `#00A844` in `assets/illustrations/intro_1..4.svg`, appearing in one soft move (no Lottie, owner's
  choice). Short Egyptian colloquial lines (owner's exception, recorded in CLAUDE.md). Top: «تخطّي»
  (this time) and «متظهرش تاني» (saved); bottom: «التالي» with an arrow, «يلا نبدأ» on the last
  screen, and «السابق» as an icon only. Sign-in shows one sheet that changes from signing in to
  signed in (or the error); sign-out leaves at once.
- Motion keeps playing when the phone's animation scale is off (owner): every controller uses
  `AnimationBehavior.preserve` (`lib/widgets/appear.dart`, sheet, route, bottom bar, spinner); a
  page appears in one soft move, not section by section; the header icons have no box.
- Always on (2026-11-26, code done, server part not deployed): the phone registers after sign-in
  (`POST /api/v1/admin/pay-devices`, package `internal/paydevices`, migration `0015_pay_devices`) and
  keeps a device key `kd1.<tenant>.<device>.<secret>` (only its SHA-256 stored) that never expires;
  `auth.RequireAuthWith` accepts `Authorization: Device <key>` as the registering user; the owner
  lists and revokes phones (`GET`/`DELETE /admin/pay-devices`). A revoked key answers
  `device_revoked` and the app signs out; a database error never does. Until the API is deployed
  the app falls back to the 24-hour token. The app keeps the key and the merchant in secure storage
  and opens offline. `KokoService.kt`: foreground service (specialUse) with a permanent
  notification «koko Pay يعمل» that switches to «لا يوجد اتصال بالإنترنت» when offline, restarts
  after a reboot (`BootReceiver`), stops on sign-out. In the app an amber strip shows while offline
  (`offline_banner.dart`). Permissions page (`setup/permissions_screen.dart`) after sign-in and from
  the home card. Status and navigation bars are see-through (edge to edge, dark icons).
- Reading (2026-11-26, live on the phone; phone keys deployed in `48d8ebf`): `SmsReceiver.kt` queues
  every new SMS on the phone (`Inbox`), `KokoService` runs the Dart reader in its own engine
  (`backgroundMain` in `main.dart`, `lib/reader/background.dart`): it keeps only the chosen senders,
  reads with the templates (`lib/templates/`), and sends to the existing
  `POST /admin/transfers/incoming` (amount in pounds, channel from the sender or the wallet SIM's
  payment app), which matches by number and exact amount. Without internet a receipt waits and is
  sent when the connection returns or on the next minute. Unread wording goes to «مطلوب تحديد
  النصوص» in the Transfers tab, which opens the marking screen on that message; the reader then
  reads the waiting ones again. The permanent notification shows the last transfer or what waits.
  Marking: `lib/templates/mark_screen.dart`. App notifications (2026-11-26): `ReceiptNotificationService.kt`
  reads only the apps chosen in the senders screen («تطبيقات الإشعارات»; other apps: name only, never text),
  skips the SMS app, and queues title and text like an SMS from that app; the first one goes to
  «مطلوب تحديد النصوص» to be marked.
- P3: device link on the API (one device per wallet number, revocable from the dashboard) and the
  route that receives a read receipt; duplicates refused by transaction number.
- P4: reading SMS and notifications on Android (background service, battery optimisation check,
  offline queue), sender pick, template marking screen.
- P5: «مطلوب تحديد النصوص» list in the app and the dashboard; dashboard card with the device state.
- P6: store transfer page updates live on match (needs the storefront API).
</content>
</invoke>
<invoke name="Bash">
<parameter name="command">cd /d/koko && ls /c/flutter /d/flutter /c/src/flutter 2>/dev/null | head -2; where.exe flutter dart 2>&1 | head -2; winget --version 2>&1 | head -1