# koko Pay

The Android app that confirms wallet transfers for a koko store. It runs on the store's phone, reads
the payment SMS and notifications of the senders the merchant chose (Vodafone Cash, InstaPay...),
reads the amount and the transaction number with the merchant's marked receipt templates, and sends
them to the API (`POST /admin/transfers/incoming`), which matches them with waiting orders.

- Sign-in: the dashboard account once, then the phone gets its own device key (`internal/paydevices`).
- Its setup (wallet SIMs, senders, templates) is saved on the server and restored on a reinstall or a
  second phone (`/admin/pay-devices/me/setup`); a sent transfer is followed until it is matched
  (`/me/receipts`); the phone reports its health every minute (`/me/health`), shown on the dashboard's
  koko Pay devices card.
- The reader runs in an always-on service (`android/.../KokoService.kt`) even when the app is closed;
  messages wait in a queue and a read receipt is saved before it is sent, so nothing is lost offline.
- Font: Thmanyah Sans (OTF files in `assets/fonts`); static text uses the tatweel rule in
  `lib/text/tatweel.dart`.

Build and install (Flutter in `C:/src/flutter`, the phone connected with USB debugging):

```
flutter analyze
flutter test
flutter build apk --release
adb install -r build/app/outputs/flutter-apk/app-release.apk
```

The API address is `https://dashboard.cocoorders.com/api/v1`; a local API is chosen with
`--dart-define=KOKO_API=...`. The release build is debug-signed until a signing key is made.
