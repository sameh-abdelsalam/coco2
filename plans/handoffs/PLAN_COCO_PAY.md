# CoCo Pay to production (owner, 2026-12-26)

Owner: "راجع وطور وانهي كوكو باي ودخلها وضع انتاج متكامل وربطها وتكون ك فيتشر منفصلة قابلة للتركيب امسكها جزء جزء". One part at a time; each reviewed, green, deployed and checked before the next.

## Stages

- [ ] 1. The reader loses nothing: restarts after an app update, drops a message from the queue only once saved, reads what arrived while the phone had stopped it, queues nothing before senders are chosen, one version number.
- [ ] 2. The rest of the app read line by line (screens, permissions, SIM, marking, sign-in) and fixed.
- [ ] 3. Release: signed APK built by CI, served by the platform with its version and checksum; the app says when a newer one exists. Needs the owner: the signing key (creating it, where it is kept).
- [ ] 4. A separate installable feature: its own page with steps (install, download on the phone, link, trial message, turn on), health in one place, uninstall keeps past payments.
- [ ] 5. Fierce tests: forged, repeated, late, wrong amount, two orders same mobile, offline queue, revoked phone, two phones, a wave; on staging, then a real phone with the owner.

## Reviewed so far (code read, 2026-12-26)

- Sound: a phone key opens only its own routes (`auth.deviceRoute`), stops when revoked or silent 60 days; a receipt is spent once under lock; exact amount only; a receipt older than the order never pays it; a message through another message center never confirms by itself; the pay page is limited per address and link.
- Already there: `coco-pay.yml` runs analyze, tests and a debug build on each app change (docs/07 said otherwise).

## Decisions for the owner

- Download from the dashboard first, Google Play later (it reviews SMS-reading apps strictly). Recommended.
- The signing key: lost means no update ever installs over the old app. One copy in GitHub secrets, one in `.access`, one off this computer.
- A real Android phone with a wallet, and one small real transfer.

## Progress log

- 2026-12-26: plan written; stage 1 written with tests.
