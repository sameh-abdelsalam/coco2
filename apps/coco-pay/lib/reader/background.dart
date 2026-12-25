import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:permission_handler/permission_handler.dart';

import '../api/api_client.dart';
import '../auth/session.dart' show cocoSecureStorage;
import '../setup/setup_store.dart';
import '../templates/receipt_template.dart';
import 'receipts.dart';

/// The background reader (owner, 2026-11-26): runs inside the always-on service (CocoService.kt)
/// even when the app is closed. New SMS wait in a queue on the phone; the reader keeps only the
/// chosen senders (anything else is dropped unread), reads each with the templates, and sends what
/// it read to the API (POST /admin/transfers/incoming, which matches it with the waiting order by
/// transaction number and exact amount). Without internet a receipt waits and is sent when the
/// connection returns or on the next check-in. A message no template reads goes to «مطلوب تحديد النصوص».

const _bg = MethodChannel('coco/bg');

/// Started by backgroundMain in main.dart (Android looks for the entry point there).
void runBackgroundReader() {
  WidgetsFlutterBinding.ensureInitialized();
  final reader = Reader();
  _bg.setMethodCallHandler((call) async {
    if (call.method == 'drain') await reader.run();
  });
  reader.run();
  // Every receipt, and the internet coming back, wake the reader at once; this is only the check-in
  // (owner, 2026-12-04: 15 minutes keeps battery and data low; the dashboard allows 20).
  Timer.periodic(const Duration(minutes: 15), (_) => reader.run());
}

/// The sent receipts still worth asking the API about (see Reader._follow).
List<String> openReceiptIds(ReceiptLog log, DateTime now) {
  final since = now.subtract(const Duration(days: 7));
  final open = log.receipts.where((r) => r.state == ReceiptState.sent && r.transferId.isNotEmpty && r.receivedAt.isAfter(since)).toList()
    ..sort((a, b) => b.receivedAt.compareTo(a.receivedAt));
  return open.take(200).map((r) => r.transferId).toList();
}

class Reader {
  Reader({ApiClient? api, Future<String?> Function()? readAuth})
      : _api = api,
        _readAuth = readAuth ?? (() => cocoSecureStorage.read(key: 'coco_auth'));
  final ApiClient? _api;
  final Future<String?> Function() _readAuth;
  bool _busy = false;
  bool _again = false;

  /// One pass: take the queue, read it, send what waits. Calls during a pass run once after it.
  Future<void> run() async {
    if (_busy) {
      _again = true;
      return;
    }
    _busy = true;
    try {
      do {
        _again = false;
        await _pass();
      } while (_again);
    } catch (_) {
      // A failed pass is tried again on the next wake or minute; the queue is kept in the log.
    } finally {
      _busy = false;
    }
  }

  Future<void> _pass() async {
    final setup = SetupStore();
    await setup.load();
    final log = await ReceiptLog.load();
    final inbox = await _bg.invokeListMethod<Map>('readInbox') ?? const [];
    final known = {for (final r in log.receipts) r.key};

    for (final m in inbox) {
      final sender = '${m['address'] ?? ''}';
      if (!setup.senders.contains(sender)) continue; // not a chosen sender: never kept or sent
      final subId = (m['subId'] as num?)?.toInt() ?? -1;
      final viaSim = setup.sims.where((s) => s.subId == subId).firstOrNull;
      final u = _message(m);
      if (!takeReceipt(setup, log, known, u, (viaSim ?? setup.sim)?.appId)) addUnread(log, u);
    }

    // What arrived while the phone had stopped the app is still in the phone's own SMS inbox.
    final passAt = DateTime.now();
    final missed = log.seenTo == null
        ? const <Map>[]
        : await _bg.invokeListMethod<Map>('smsSince', {'senders': setup.senders, 'since': log.seenTo!.millisecondsSinceEpoch});
    for (final m in missed ?? const <Map>[]) {
      takeMissed(setup, log, known, _message(m));
    }
    // Two minutes again next time: a message being saved right now is not skipped. Without the
    // permission nothing was read, so the start stays where it is. A full page goes on from its end.
    if (missed != null) {
      log.seenTo = missed.length < 200 ? passAt.subtract(const Duration(minutes: 2)) : _message(missed.last).receivedAt;
    }

    // Messages waiting for marking that a new template now reads or skips.
    final still = <Unread>[];
    for (final u in log.unread) {
      // A sender the merchant removed is no longer read, backlog included.
      if (!setup.senders.contains(u.sender)) continue;
      if (!takeReceipt(setup, log, known, u, setup.sim?.appId)) still.add(u);
    }
    log.unread = still;
    // Saved, then dropped from the queue, then sent: a pass cut short anywhere (no network for long,
    // the phone closing the service) loses nothing, and a message read twice counts once.
    await log.save();
    if (inbox.isNotEmpty) await _bg.invokeMethod<void>('dropInbox', {'ids': [for (final m in inbox) '${m['id']}']});

    await sendWaiting(log);
    await log.save();
    await _status(log);
  }

  Unread _message(Map m) => Unread(
        sender: '${m['address'] ?? ''}',
        body: '${m['body'] ?? ''}',
        receivedAt: DateTime.fromMillisecondsSinceEpoch((m['date'] as num?)?.toInt() ?? DateTime.now().millisecondsSinceEpoch),
        center: '${m['center'] ?? ''}',
        source: '${m['source'] ?? 'sms'}',
        subId: (m['subId'] as num?)?.toInt() ?? -1,
      );

  /// The same text caught twice (a notification posted again, an SMS read again from the phone's
  /// inbox, where it carries another time) waits for marking once.
  void addUnread(ReceiptLog log, Unread u) {
    if (!log.unread.any((x) => x.sender == u.sender && x.body == u.body)) log.unread.add(u);
  }

  /// One SMS from the phone's inbox. Most were already read as they arrived, so it only adds: it
  /// never clears a suspect receipt, and without its message center (which the inbox does keep for
  /// the template's sample) it is suspect itself.
  void takeMissed(SetupStore setup, ReceiptLog log, Set<String> known, Unread u) {
    final hit = matchWith(setup.templates, u.sender, u.body);
    if (hit == null) {
      addUnread(log, u);
      return;
    }
    final appId = (setup.sims.where((s) => s.subId == u.subId).firstOrNull ?? setup.sim)?.appId;
    if (hit.read == null || known.contains('${channelOf(u.sender, fallback: appId ?? 'vodafone_cash')}|${hit.read!.reference}')) return;
    takeReceipt(setup, log, known, u, appId, noCenter: hit.template.center.isNotEmpty && u.center.isEmpty);
  }

  /// Reads one message with the templates into the log; false when it needs marking. A skipped
  /// wording ("not a transfer message") is dropped. An SMS through another message center than the
  /// template's sample is kept as suspect (the API sends it for review, never confirms with it).
  bool takeReceipt(SetupStore setup, ReceiptLog log, Set<String> known, Unread u, String? appId, {bool noCenter = false}) {
    final hit = matchWith(setup.templates, u.sender, u.body);
    if (hit == null) return false;
    final read = hit.read;
    if (read == null) return true;
    final center = hit.template.center;
    // An SMS on a SIM the merchant did not choose (the SIM moved, was replaced, or this is a
    // second phone with the restored setup) is kept as suspect for review instead of being
    // dropped unseen: the API never confirms an order with it by itself.
    final unknownSim = u.source == 'sms' && u.subId >= 0 && setup.sims.isNotEmpty && setup.sims.every((s) => s.subId != u.subId);
    final r = Receipt(
      sender: u.sender,
      // A notification (InstaPay or a bank app) is an InstaPay transfer unless its name says
      // otherwise; it never takes the wallet SIM's channel.
      channel: channelOf(u.sender, fallback: u.source == 'notification' ? 'instapay' : (appId ?? 'vodafone_cash')),
      amountPiasters: read.amountPiasters,
      reference: read.reference,
      receivedAt: u.receivedAt,
      state: ReceiptState.waiting,
      phone: read.phone,
      suspect: noCenter || unknownSim || (u.source == 'sms' && !sameCenter(center, u.center)),
    );
    if (known.add(r.key)) {
      log.receipts.add(r);
    } else if (!r.suspect) {
      // The same receipt twice (SMS and notification) counts once, but a trusted copy of a suspect
      // one is sent again: the API then clears it and may confirm the order. A receipt the API
      // refused is also read again once its template is fixed, instead of staying failed for good.
      final i = log.receipts.indexWhere(
          (x) => x.key == r.key && x.state != ReceiptState.matched && (x.suspect || x.state == ReceiptState.failed));
      if (i >= 0) log.receipts[i] = r;
    }
    return true;
  }

  /// Sends every waiting receipt. A receipt the server refuses as incomplete is failed for
  /// good with its reason; anything else (no internet, subscription ended, phone revoked,
  /// server down) keeps it waiting with the reason shown to the merchant, and stops the pass
  /// instead of asking the same failing question for every receipt.
  Future<void> sendWaiting(ReceiptLog log) async {
    final auth = await _readAuth();
    if (auth == null) return;
    final api = (_api ?? ApiClient())..authorization = auth;
    var online = true;
    for (var i = 0; i < log.receipts.length && online; i++) {
      final r = log.receipts[i];
      if (r.state != ReceiptState.waiting) continue;
      try {
        final res = await api.post('/admin/transfers/incoming', {
          'channel': r.channel,
          // The API reads pounds and stores piasters; piasters / 100 writes the exact 2-decimal value.
          'amount': r.amountPiasters / 100,
          'reference': r.reference,
          'from': r.sender,
          'senderPhone': r.phone,
          'suspect': r.suspect,
          'receivedAt': r.receivedAt.toUtc().toIso8601String(),
        });
        final data = res['data'] is Map ? res['data'] as Map : null;
        final orderId = data?['orderId'] is String ? data!['orderId'] as String : null;
        log.receipts[i] = r.copyWith(
          state: orderId == null ? ReceiptState.sent : ReceiptState.matched,
          orderId: orderId,
          number: data?['number'] is String ? data!['number'] as String : null,
          transferId: data?['id'] is String ? data!['id'] as String : null,
          error: '',
        );
      } on ApiError catch (e) {
        // The orders handler answers an incomplete receipt with code "validation"
        // (writeError in handler.go); that receipt will never be accepted as it stands.
        if (e.code == 'validation' || e.code == 'validation_failed' || e.code == 'bad_request') {
          final reason = e.fields.values.firstOrNull ?? e.message;
          log.receipts[i] = r.copyWith(state: ReceiptState.failed, error: reason);
        } else {
          log.receipts[i] = r.copyWith(error: e.code == 'network' ? '' : e.message);
          online = false; // everything left waits for the next pass
        }
      }
    }
    if (online) await _follow(api, log);
    // The health report goes even when a send stopped the pass (a revoked phone, a stopped
    // subscription): that is exactly when the dashboard needs to see the waiting count.
    await _report(api, log);
  }

  /// Receipts sent without a matching order may be matched later (the customer enters the number,
  /// or the merchant matches it on the dashboard, which can be days later): their state is
  /// asked again for a week, newest first, at most the API's 200 ids.
  Future<void> _follow(ApiClient api, ReceiptLog log) async {
    final open = openReceiptIds(log, DateTime.now());
    if (open.isEmpty) return;
    try {
      final res = await api.get('/admin/pay-devices/me/receipts?ids=${open.join(',')}');
      for (final raw in (res['data'] is List ? res['data'] as List : const [])) {
        if (raw is! Map) continue;
        final m = raw;
        final orderId = m['orderId'] is String ? m['orderId'] as String : null;
        if (orderId == null) continue;
        final i = log.receipts.indexWhere((r) => r.transferId == m['id']);
        if (i >= 0) log.receipts[i] = log.receipts[i].copyWith(state: ReceiptState.matched, orderId: orderId, orderNumber: '${m['orderNumber'] ?? ''}');
      }
    } on ApiError {
      // asked again on the next pass
    }
  }

  /// Tells the dashboard how this phone is doing, on every pass (it also marks the phone as seen).
  Future<void> _report(ApiClient api, ReceiptLog log) async {
    final perms = <String, bool>{};
    try {
      perms['sms'] = await Permission.sms.isGranted;
      perms['phone'] = await Permission.phone.isGranted;
      perms['notifications'] = await Permission.notification.isGranted;
      perms['battery'] = await Permission.ignoreBatteryOptimizations.isGranted;
      perms['notificationAccess'] = await _bg.invokeMethod<bool>('notificationAccess') ?? false;
    } catch (_) {
      // permissions cannot be read from here: sent without them
    }
    DateTime? last;
    for (final r in log.receipts) {
      if (last == null || r.receivedAt.isAfter(last)) last = r.receivedAt;
    }
    try {
      await api.put('/admin/pay-devices/me/health', {
        'permissions': perms,
        'serviceRunning': true,
        'waiting': log.receipts.where((r) => r.state == ReceiptState.waiting).length,
        'unread': log.unread.length,
        'failed': log.receipts.where((r) => r.state == ReceiptState.failed).length,
        'lastReceiptAt': last?.toUtc().toIso8601String(),
        'appVersion': appVersion,
      });
    } on ApiError {
      // offline: reported on the next pass
    }
  }

  /// The permanent notification's line: the last receipt, or what waits.
  Future<void> _status(ReceiptLog log) async {
    final waiting = log.receipts.where((r) => r.state == ReceiptState.waiting).length;
    String line = '';
    if (log.unread.isNotEmpty) {
      line = 'رسائل تحتاج تحديد المبلغ ورقم العملية: ${log.unread.length}';
    } else if (waiting > 0) {
      line = 'تحويلات تنتظر الإرسال: $waiting';
    } else if (log.receipts.isNotEmpty) {
      final r = log.receipts.first;
      line = 'آخر تحويل: ${formatAmount(r.amountPiasters)} ج.م${r.state == ReceiptState.matched ? '، تم التأكيد' : ''}';
    }
    try {
      await _bg.invokeMethod<void>('status', {'line': line});
    } on MissingPluginException {
      // not inside the service
    }
  }
}
