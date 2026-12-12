import 'package:flutter/services.dart';

import '../templates/receipt_template.dart' show latinDigits;

/// What the phone itself knows (MainActivity.kt, channel "coco/device"): its SIM cards and who sends
/// it SMS. Android only; elsewhere both lists are empty.

class SimCard {
  const SimCard({required this.subId, required this.slot, required this.carrier, required this.name, required this.number});
  final int subId;
  final int slot;
  final String carrier;
  final String name;

  /// The SIM's own number as Android reports it (01...), or "" when the SIM does not store it.
  final String number;

  factory SimCard.fromMap(Map m) => SimCard(
        subId: (m['subId'] as num?)?.toInt() ?? -1,
        slot: (m['slot'] as num?)?.toInt() ?? 1,
        carrier: '${m['carrier'] ?? ''}',
        name: '${m['name'] ?? ''}',
        number: localPhone('${m['number'] ?? ''}'),
      );
}

class SmsSender {
  const SmsSender({required this.address, required this.lastBody, required this.lastDate, required this.count});
  final String address;
  final String lastBody;
  final DateTime lastDate;
  final int count;

  factory SmsSender.fromMap(Map m) => SmsSender(
        address: '${m['address'] ?? ''}',
        lastBody: '${m['lastBody'] ?? ''}',
        lastDate: DateTime.fromMillisecondsSinceEpoch((m['lastDate'] as num?)?.toInt() ?? 0),
        count: (m['count'] as num?)?.toInt() ?? 0,
      );

  /// Looks like a wallet or bank receipt sender (shown first in the list).
  bool get likelyWallet {
    final a = address.toLowerCase();
    final b = lastBody.toLowerCase();
    const names = ['vf-cash', 'vfcash', 'vodafone', 'instapay', 'etisalat', 'e&', 'orange', 'we pay', 'cib', 'nbe', 'banque', 'bank'];
    const words = ['استلام', 'تم تحويل', 'تحويل', 'رصيد', 'المبلغ', 'عملية', 'received', 'transaction'];
    return names.any(a.contains) || words.any(b.contains);
  }
}

/// Egyptian mobile in the stored form (01xxxxxxxxx): drops +20 / 20 and anything that is not a digit.
String localPhone(String raw) {
  var d = latinDigits(raw).replaceAll(RegExp(r'[^0-9]'), '');
  if (d.startsWith('0020')) d = d.substring(4);
  if (d.startsWith('20') && d.length == 12) d = d.substring(2);
  if (d.length == 10 && d.startsWith('1')) d = '0$d';
  return d;
}

class Device {
  static const _ch = MethodChannel('coco/device');

  static Future<List<SimCard>> sims() async {
    try {
      final list = await _ch.invokeListMethod<Map>('sims') ?? const [];
      return list.map(SimCard.fromMap).toList();
    } on MissingPluginException {
      return const [];
    }
  }

  static Future<List<SmsSender>> smsSenders() async {
    try {
      final list = await _ch.invokeListMethod<Map>('smsSenders') ?? const [];
      final senders = list.map(SmsSender.fromMap).where((s) => s.address.isNotEmpty).toList();
      senders.sort((a, b) => a.likelyWallet == b.likelyWallet ? b.lastDate.compareTo(a.lastDate) : (a.likelyWallet ? -1 : 1));
      return senders;
    } on MissingPluginException {
      return const [];
    }
  }
}

/// One SMS from a chosen sender.
class SmsMessage {
  const SmsMessage({required this.address, required this.body, required this.date, this.center = ''});
  final String address;
  final String body;
  final DateTime date;

  /// The network's message center that delivered it ('' for app notifications).
  final String center;
}

/// The newest messages from the chosen senders only (MainActivity.smsFrom).
Future<List<SmsMessage>> smsFrom(List<String> senders, {int limit = 30}) async {
  try {
    final list = await const MethodChannel('coco/device').invokeListMethod<Map>('smsFrom', {'senders': senders, 'limit': limit}) ?? const [];
    return list
        .map((m) => SmsMessage(
              address: '${m['address'] ?? ''}',
              body: '${m['body'] ?? ''}',
              date: DateTime.fromMillisecondsSinceEpoch((m['date'] as num?)?.toInt() ?? 0),
              center: '${m['center'] ?? ''}',
            ))
        .toList();
  } on MissingPluginException {
    return const [];
  }
}

/// An app seen posting notifications on this phone (its name only), and whether its notifications
/// are read (ReceiptNotificationService.kt).
class NotificationApp {
  const NotificationApp({required this.package, required this.label, required this.chosen, this.icon});
  final String package;
  final String label;
  final bool chosen;
  final Uint8List? icon;
}

Future<List<NotificationApp>> notificationApps() async {
  try {
    final list = await const MethodChannel('coco/device').invokeListMethod<Map>('notificationApps') ?? const [];
    return list
        .map((m) => NotificationApp(package: '${m['package']}', label: '${m['label']}', chosen: m['chosen'] == true, icon: m['icon'] as Uint8List?))
        .where((a) => a.package.isNotEmpty)
        .toList();
  } on MissingPluginException {
    return const [];
  }
}

/// The names of the chosen notification apps: these senders are apps, not SMS senders.
Future<Set<String>> chosenAppLabels() async {
  try {
    return {...?await const MethodChannel('coco/device').invokeListMethod<String>('chosenAppLabels')};
  } on MissingPluginException {
    return const {};
  }
}

Future<void> chooseNotificationApps(List<String> packages) async {
  try {
    await const MethodChannel('coco/device').invokeMethod<void>('chooseNotificationApps', {'packages': packages});
  } on MissingPluginException {
    // not Android
  }
}
