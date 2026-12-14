# CoCo Pay

The Android app that confirms wallet transfers for a CoCo Orders store. It runs on the store's phone, reads
the payment SMS and notifications of the senders the merchant chose (Vodafone Cash, InstaPay...),
reads the amount and the transaction number with the merchant's marked receipt templates, and sends
them to the API (`POST /admin/transfers/incoming`), which matches them with waiting orders.

- Sign-in: the dashboard account (mobile number and password) once, then the phone gets its own device key (`internal/paydevices`).
- Its setup (wallet SIMs, senders, templates) is saved on the server and restored on a reinstall or a
  second phone (`/admin/pay-devices/me/setup`); a sent transfer is followed until it is matched
  (`/me/receipts`); the phone reports its health every 15 minutes and on every receipt (`/me/health`), shown on the dashboard's
  CoCo Pay devices card.
- A template reads only messages with the same whole wording; offers and balance messages can be
  marked "not a transfer" and are skipped. Wallet templates need the sender's mobile, InstaPay and
  bank ones only the amount and number. Templates are edited or deleted in Settings.
- Each SMS template keeps its network message center; an SMS through another one is sent as
  `suspect` and the API never confirms an order with it (the merchant confirms by hand).
- The reader runs in an always-on service (`android/.../CocoService.kt`) even when the app is closed;
  messages wait in a queue and a read receipt is saved before it is sent, so nothing is lost offline.
- Font: Thmanyah Sans (OTF files in `assets/fonts`); titles use `ss01` (الحروف المرسلة),
  and no tatweel anywhere (owner, 2026-12-04).

Build and install (Flutter in `C:/src/flutter`, the phone connected with USB debugging):

```
flutter analyze
flutter test
flutter build apk --release
adb install -r build/app/outputs/flutter-apk/app-release.apk
```

The API address is `https://dashboard.cocoorders.com/api/v1`; a local API is chosen with
`--dart-define=COCO_API=...`. The release build is debug-signed until a signing key is made.

Platform notes:

- Android is the working platform: the SMS receiver, the notification listener and the
  always-on service are Android code (`android/.../kotlin`). The `ios/` folder is the Flutter
  scaffold only; iOS gives no app access to SMS or other apps' notifications, so the reader
  cannot run there and the app must not be shipped for iPhone as it stands.
- The release build is still debug-signed (see `android/app/build.gradle`): a real signing key
  and Play Console setup are needed before any store release, and the SMS and notification
  access permissions need a Play policy declaration (core functionality) plus the data safety
  form. Until then the app is installed directly on the store's phone.
- `appVersion` in `lib/api/api_client.dart` is sent with the health report; keep it equal to
  `version` in `pubspec.yaml` when either changes.
