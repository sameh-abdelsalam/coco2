import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/api_client.dart';
import '../templates/receipt_template.dart';
import 'device.dart';

/// The wallet numbers and InstaPay addresses the store set in its installed payment apps (Vodafone Cash, Etisalat Cash,
/// Orange Money... `accounts` in the app's settings), from GET /admin/integrations.
class WalletNumber {
  const WalletNumber({required this.number, required this.app, this.appId = ''});
  final String number;
  final String app;

  /// The payment app's id on the API (vodafone_cash, instapay...), sent with each receipt.
  final String appId;
}

bool isMobile(String n) => RegExp(r'^01[0125][0-9]{8}$').hasMatch(n);

Future<List<WalletNumber>> fetchWalletNumbers(ApiClient api) async {
  final res = await api.get('/admin/integrations');
  final rawList = res['data'] ?? res['integrations'] ?? res['items'];
  final list = rawList is List ? rawList : const [];
  final out = <WalletNumber>[];
  for (final raw in list) {
    if (raw is! Map) continue;
    final i = raw;
    if (i['kind'] != 'payment' || i['installed'] != true) continue;
    final settings = i['settings'];
    final accounts = settings is Map ? settings['accounts'] : null;
    for (final acc in (accounts is List ? accounts : const [])) {
      // InstaPay also receives on an address (name@instapay, or a mobile before the @).
      final address = '$acc'.trim();
      final n = address.contains('@') ? address : localPhone(address);
      if (isMobile(n) || (i['id'] == 'instapay' && address.contains('@'))) out.add(WalletNumber(number: n, app: '${i['name'] ?? ''}', appId: '${i['id'] ?? ''}'));
    }
  }
  return out;
}

/// The chosen wallet SIMs, SMS senders and receipt templates. Kept on this phone and on the server
/// (owner, 2026-12-03), so a reinstalled or second phone of the store starts from them.
class SetupStore extends ChangeNotifier {
  /// Set by the session once signed in with a phone key; every change is then saved on the server.
  ApiClient? api;

  bool get isEmpty => sims.isEmpty && senders.isEmpty && templates.isEmpty;

  Map<String, Object> toJson() => {
        'sims': sims.map((s) => s.toJson()).toList(),
        'senders': senders,
        'templates': templates.map((t) => t.toJson()).toList(),
      };

  static const _dirtyKey = 'coco_setup_dirty';
  int _pushGen = 0;
  Future<void> _pushChain = Future.value();

  /// Whether this phone changed its setup since the server last took it. Absent (a setup from
  /// before this flag) counts as changed once, so an offline change still reaches the server.
  Future<bool> _isDirty() async => (await SharedPreferences.getInstance()).getBool(_dirtyKey) ?? true;

  /// Saves the setup on the server; a failure (no internet) is retried on the next change or start.
  /// Pushes run one after another: two changes in a row must never reach the server out of
  /// order and leave the older setup saved last.
  Future<void> push() {
    final run = _pushChain.then((_) => _pushNow());
    _pushChain = run.catchError((_) {});
    return run;
  }

  Future<void> _pushNow() async {
    final a = api;
    if (a == null || !(a.authorization ?? '').startsWith('Device ')) return;
    final gen = ++_pushGen;
    final p = await SharedPreferences.getInstance();
    await p.setBool(_dirtyKey, true);
    try {
      await a.put('/admin/pay-devices/me/setup', toJson());
      if (gen == _pushGen) await p.setBool(_dirtyKey, false);
    } on ApiError {
      // kept on the phone, marked changed; sent again later
    }
  }

  /// A phone with nothing set up takes the server's setup: its own (after a reinstall) or another
  /// phone's of the same store (senders and templates only: a SIM belongs to one phone).
  /// A phone that already has a setup sends it only when it changed here: pushing on every
  /// start would let a phone with an old setup overwrite a newer one from the store's
  /// other phone.
  Future<void> syncWithServer() async {
    final a = api;
    if (a == null || !(a.authorization ?? '').startsWith('Device ')) return;
    if (!isEmpty) {
      await _chooseApps();
      if (await _isDirty()) await push();
      return;
    }
    try {
      final res = await a.get('/admin/pay-devices/me/setup');
      final data = res['data'] as Map? ?? const {};
      final own = res['from'] == 'phone';
      // The merchant started setting up by hand while the answer was on its way: that wins.
      if (!isEmpty) return await push();
      // Read the whole setup before saving any of it: half a setup (senders without their
      // templates) would stop the phone asking the server again and read nothing.
      final newSims = own
          ? List<ChosenSim>.unmodifiable(((data['sims'] as List?) ?? const []).map((m) => ChosenSim.fromJson(m as Map)))
          : sims;
      final newSenders = List<String>.unmodifiable(((data['senders'] as List?) ?? const []).map((x) => '$x'));
      final newTemplates =
          List<ReceiptTemplate>.unmodifiable(((data['templates'] as List?) ?? const []).map((m) => ReceiptTemplate.fromJson(m as Map)));
      final p = await SharedPreferences.getInstance();
      if (own) {
        sims = newSims;
        await p.setString(_simsKey, jsonEncode(sims.map((s) => s.toJson()).toList()));
      }
      senders = newSenders;
      await p.setStringList(_sendersKey, senders);
      templates = newTemplates;
      await p.setString(_templatesKey, jsonEncode(templates.map((x) => x.toJson()).toList()));
      await p.setBool(_dirtyKey, false);
      await syncSendersToPhone();
      await _chooseApps();
      notifyListeners();
    } on ApiError {
      // offline: the phone is set up by hand or on the next start
    } catch (_) {
      // a setup this version cannot read is ignored
    }
  }

  /// After a reinstall the phone forgot which apps it reads: an installed app named among the chosen
  /// senders is chosen again, or its transfers would be missed with every step showing as done.
  /// Looked at on every start: the app may be installed later. A name that also sends SMS is left
  /// to the merchant.
  Future<void> _chooseApps() async {
    try {
      final apps = await notificationApps();
      if (!apps.any((a) => !a.chosen && senders.contains(a.label))) return;
      final sms = {for (final s in await Device.smsSenders()) s.address};
      final back = [for (final a in apps) if (a.chosen || (senders.contains(a.label) && !sms.contains(a.label))) a.package];
      if (back.length == apps.where((a) => a.chosen).length) return;
      await chooseNotificationApps(back);
      notifyListeners();
    } catch (_) {
      // the phone did not answer: looked at again on the next start
    }
  }

  static const _simKey = 'coco_wallet_sim'; // one SIM, before several were allowed
  static const _simsKey = 'coco_wallet_sims';
  static const _sendersKey = 'coco_senders';

  /// The SIMs that receive wallet transfers (owner, 2026-11-26: more than one is allowed).
  List<ChosenSim> sims = const [];

  /// The first wallet SIM (its payment app is the default for senders that do not name one).
  ChosenSim? get sim => sims.isEmpty ? null : sims.first;
  List<String> senders = const [];

  bool get simDone => sims.isNotEmpty;
  bool get sendersDone => senders.isNotEmpty;
  /// Chosen senders with no receipt template yet: their transfers wait for marking, so
  /// automatic confirmation is not ready while any is missing.
  List<String> get sendersWithoutTemplate =>
      senders.where((s) => !templates.any((t) => t.sender == s && !t.ignore)).toList();

  bool get templatesDone => senders.isNotEmpty && sendersWithoutTemplate.isEmpty;

  /// Templates that read receipts (skipped "not a transfer" wordings left out).
  int get receiptTemplates => templates.where((t) => !t.ignore).length;

  /// Receipt templates marked on this phone, oldest first.
  List<ReceiptTemplate> templates = const [];
  static const _templatesKey = 'coco_templates';

  Future<void> addTemplate(ReceiptTemplate t) async {
    templates = List.unmodifiable([...templates, t]);
    await (await SharedPreferences.getInstance()).setString(_templatesKey, jsonEncode(templates.map((x) => x.toJson()).toList()));
    notifyListeners();
    await push();
  }

  Future<void> removeTemplate(ReceiptTemplate t) async {
    // By value: the list may have been read again (new objects) since the screen took [t].
    templates = List.unmodifiable(templates.where((x) => !(x.sender == t.sender && x.sample == t.sample && x.ignore == t.ignore)));
    await (await SharedPreferences.getInstance()).setString(_templatesKey, jsonEncode(templates.map((x) => x.toJson()).toList()));
    notifyListeners();
    await push();
  }

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    await p.reload(); // the background reader and the screens run apart
    // A damaged entry is dropped, never fatal: the reader must keep working.
    List<T> entries<T>(String? raw, T Function(Map) read) {
      if (raw == null) return const [];
      try {
        final decoded = jsonDecode(raw);
        final list = decoded is List ? decoded : [decoded];
        return List.unmodifiable([
          for (final m in list)
            if (m is Map)
              ...() {
                try {
                  return [read(m)];
                } catch (_) {
                  return <T>[];
                }
              }(),
        ]);
      } catch (_) {
        return const [];
      }
    }

    final list = p.getString(_simsKey);
    sims = list != null ? entries(list, ChosenSim.fromJson) : entries(p.getString(_simKey), ChosenSim.fromJson);
    senders = p.getStringList(_sendersKey) ?? const [];
    templates = entries(p.getString(_templatesKey), ReceiptTemplate.fromJson);
    notifyListeners();
  }

  /// Adds a wallet SIM, or updates it when it was chosen before.
  Future<void> chooseSim(ChosenSim value) async {
    sims = List.unmodifiable([...sims.where((s) => s.subId != value.subId), value]);
    await _saveSims();
  }

  Future<void> removeSim(ChosenSim value) async {
    sims = List.unmodifiable(sims.where((s) => s.subId != value.subId));
    await _saveSims();
  }

  Future<void> _saveSims() async {
    final p = await SharedPreferences.getInstance();
    await p.setString(_simsKey, jsonEncode(sims.map((s) => s.toJson()).toList()));
    await p.remove(_simKey);
    notifyListeners();
    await push();
  }

  Future<void> chooseSenders(List<String> value) async {
    senders = List.unmodifiable(value);
    await (await SharedPreferences.getInstance()).setStringList(_sendersKey, value);
    await syncSendersToPhone();
    notifyListeners();
    await push();
  }

  /// Tells the phone side which SMS senders are chosen, so SmsReceiver queues nothing else:
  /// the phone's other messages are never kept on it. Also called at sign-in and restore, so
  /// a choice saved before this existed is enforced from the next start.
  Future<void> syncSendersToPhone() async {
    try {
      await const MethodChannel('coco/device').invokeMethod<void>('setSenders', {'senders': senders});
    } catch (_) {
      // Not Android: the reader still filters by sender before keeping anything.
    }
  }

  Future<void> clear() async {
    final p = await SharedPreferences.getInstance();
    await p.remove(_simKey);
    await p.remove(_simsKey);
    await p.remove(_sendersKey);
    await p.remove(_templatesKey);
    await p.remove(_dirtyKey);
    templates = const [];
    sims = const [];
    senders = const [];
    await syncSendersToPhone();
    // The chosen notification apps are this store's choice too: none stays chosen for the
    // next sign-in on this phone.
    try {
      await const MethodChannel('coco/device').invokeMethod<void>('chooseNotificationApps', {'packages': <String>[]});
    } catch (_) {}
    notifyListeners();
  }
}

class ChosenSim {
  const ChosenSim({required this.subId, required this.slot, required this.carrier, required this.number, required this.app, this.appId = ''});
  final int subId;
  final int slot;
  final String carrier;
  final String number;
  final String app;
  final String appId;

  Map<String, Object> toJson() => {'subId': subId, 'slot': slot, 'carrier': carrier, 'number': number, 'app': app, 'appId': appId};
  factory ChosenSim.fromJson(Map m) => ChosenSim(
        subId: (m['subId'] as num).toInt(),
        slot: (m['slot'] as num).toInt(),
        carrier: '${m['carrier']}',
        number: '${m['number']}',
        app: '${m['app'] ?? ''}',
        appId: '${m['appId'] ?? ''}',
      );
}

/// How a chosen SIM is shown: "شريحة 1  01012345678  فودافون كاش".
/// The SIM's number only (owner, 2026-12-04); its slot when the phone does not tell the number.
String simLabel(ChosenSim s) => s.number.isNotEmpty ? s.number : 'شريحة ${s.slot}';
