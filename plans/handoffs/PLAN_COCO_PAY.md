# CoCo Pay to production (owner, 2026-12-26)

Owner: "راجع وطور وانهي كوكو باي ودخلها وضع انتاج متكامل وربطها وتكون ك فيتشر منفصلة قابلة للتركيب امسكها جزء جزء". One part at a time; each reviewed, green, deployed and checked before the next.

## Stages

- [ ] 1. The reader loses nothing: restarts after an app update, drops a message from the queue only once saved, reads what arrived while the phone had stopped it, queues nothing before senders are chosen, one version number.
- [ ] 2. The rest of the app read line by line (screens, permissions, SIM, marking, sign-in) and fixed. Found so far:
  - The header's search and notifications buttons do nothing real (`main.dart`: "soon" sheet, always "no notifications").
  - Android 13+ keeps notification access closed for an app installed from a file until «السماح بالإعدادات المحظورة» is opened: the permissions page must explain it.
  - Phone makers' own auto-start switch (Xiaomi, Oppo, Huawei...) is never mentioned.
- [ ] 3. Release: signed APK built by CI, served by the platform with its version and checksum; the app says when a newer one exists. Needs the owner: the signing key (creating it, where it is kept).
- [ ] 4. A separate installable feature: its own page with steps (install, download on the phone, link, trial message, turn on), health in one place, uninstall keeps past payments.
- [ ] 5. Fierce tests: forged, repeated, late, wrong amount, two orders same mobile, offline queue, revoked phone, two phones, a wave; on staging, then a real phone with the owner.

## Reviewed so far (code read, 2026-12-26)

- Sound: a phone key opens only its own routes (`auth.deviceRoute`), stops when revoked or silent 60 days; a receipt is spent once under lock; exact amount only; a receipt older than the order never pays it; a message through another message center never confirms by itself; the pay page is limited per address and link.
- Already there: `coco-pay.yml` runs analyze, tests and a debug build on each app change (docs/07 said otherwise).

## Decisions for the owner

- Google Play first (changed 2026-12-26, recommended). Play Protect blocks installing an app that reads SMS or notifications from a browser or a file, reported in 185 markets (Egypt not confirmed), and unverified developers are blocked worldwide from 2027. Play's SMS policy lists two exceptions that fit: "SMS-based financial transactions" and "SMS-based money management" (support.google.com/googleplay/android-developer/answer/10208820); a declaration form and a review of up to several weeks. A direct file stays for our own trial only.
- The Play developer account is the owner's to open (identity and a paid registration).
- The signing key: with Play App Signing Google keeps the app key and ours is only the upload key, which can be replaced if lost.
- A real Android phone with a wallet, and one small real transfer.

## Progress log

- 2026-12-26: plan written; stage 1 written with tests; review fixed two holes (a late-read SMS keeps the time the network sent it, and stays suspect without its message center even after waiting for a template).
