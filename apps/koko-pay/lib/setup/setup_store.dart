import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/api_client.dart';
import '../templates/receipt_template.dart';
import 'device.dart';

/// The wallet numbers the store set in its installed payment apps (Vodafone Cash, Etisalat Cash,
/// Orange Money... `accounts` in the app's settings), from GET /admin/integrations.
class WalletNumber {
  const WalletNumber({required this.number, required this.app, this.appId = ''});
  final String number;
  final String app;

  /// The payment app's id on the API (vodafone_cash, instapay...), sent with each receipt.
  final String appId;
}

Future<List<WalletNumber>> fetchWalletNumbers(ApiClient api) async {
  final res = await api.get('/admin/integrations');
  final list = (res['data'] ?? res['integrations'] ?? res['items']) as List? ?? const [];
  final out = <WalletNumber>[];
  for (final raw in list) {
    final i = raw as Map;
    if (i['kind'] != 'payment' || i['installed'] != true) continue;
    for (final acc in ((i['settings'] as Map?)?['accounts'] as List? ?? const [])) {
      final n = localPhone('$acc');
      if (RegExp(r'^01[0125][0-9]{8}$').hasMatch(n)) out.add(WalletNumber(number: n, app: '${i['name'] ?? ''}', appId: '${i['id'] ?? ''}'));
    }
  }
  return out;
}

/// The chosen wallet SIM and SMS senders, kept on this phone (the API keeps them from phase P3).
class SetupStore extends ChangeNotifier {
  static const _simKey = 'koko_wallet_sim';
  static const _sendersKey = 'koko_senders';

  ChosenSim? sim;
  List<String> senders = const [];

  bool get simDone => sim != null;
  bool get sendersDone => senders.isNotEmpty;
  bool get templatesDone => templates.isNotEmpty;

  /// Receipt templates marked on this phone, oldest first.
  List<ReceiptTemplate> templates = const [];
  static const _templatesKey = 'koko_templates';

  Future<void> addTemplate(ReceiptTemplate t) async {
    templates = List.unmodifiable([...templates, t]);
    await (await SharedPreferences.getInstance()).setString(_templatesKey, jsonEncode(templates.map((x) => x.toJson()).toList()));
    notifyListeners();
  }

  Future<void> removeTemplate(ReceiptTemplate t) async {
    templates = List.unmodifiable(templates.where((x) => !identical(x, t)));
    await (await SharedPreferences.getInstance()).setString(_templatesKey, jsonEncode(templates.map((x) => x.toJson()).toList()));
    notifyListeners();
  }

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    await p.reload(); // the background reader and the screens run apart
    final s = p.getString(_simKey);
    sim = s == null ? null : ChosenSim.fromJson(jsonDecode(s) as Map);
    senders = p.getStringList(_sendersKey) ?? const [];
    final tj = p.getString(_templatesKey);
    templates = tj == null ? const [] : List.unmodifiable((jsonDecode(tj) as List).map((m) => ReceiptTemplate.fromJson(m as Map)));
    notifyListeners();
  }

  Future<void> chooseSim(ChosenSim value) async {
    sim = value;
    await (await SharedPreferences.getInstance()).setString(_simKey, jsonEncode(value.toJson()));
    notifyListeners();
  }

  Future<void> chooseSenders(List<String> value) async {
    senders = List.unmodifiable(value);
    await (await SharedPreferences.getInstance()).setStringList(_sendersKey, value);
    notifyListeners();
  }

  Future<void> clear() async {
    final p = await SharedPreferences.getInstance();
    await p.remove(_simKey);
    await p.remove(_sendersKey);
    await p.remove(_templatesKey);
    templates = const [];
    sim = null;
    senders = const [];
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
String simLabel(ChosenSim s) => ['شريحة ${s.slot}', s.number, s.app].where((x) => x.isNotEmpty).join('  ');
