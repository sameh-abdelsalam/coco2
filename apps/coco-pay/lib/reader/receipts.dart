import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../templates/receipt_template.dart' show latinDigits;

/// What the phone read and where each receipt stands, kept on the phone (shared by the background
/// reader, which writes, and the screens, which read). Two lists: receipts that were read (sent,
/// waiting for the internet, matched to an order...) and messages from a chosen sender that no
/// template could read («مطلوب تحديد النصوص»).

enum ReceiptState {
  /// Read, waiting for the internet to be sent.
  waiting,

  /// Sent; no waiting order has this number and amount yet (it matches when the customer enters it).
  sent,

  /// Sent and matched to an order, which is now paid.
  matched,

  /// The API refused it (incomplete message).
  failed,
}

class Receipt {
  const Receipt({
    required this.sender,
    required this.channel,
    required this.amountPiasters,
    required this.reference,
    required this.receivedAt,
    required this.state,
    this.orderId,
    this.phone = '',
    this.number = '',
    this.transferId = '',
    this.orderNumber = '',
    this.suspect = false,
    this.error = '',
  });

  /// Came through another network message center than the template's sample: possibly forged, so
  /// the API keeps it for the merchant's review instead of confirming an order with it.
  final bool suspect;

  /// Why the last send did not go through, in the server's words ('' when it did or never tried).
  final String error;

  /// The transfer's id on the API, kept to ask later what became of it (matched on the dashboard).
  final String transferId;

  /// The order it paid (its number), once matched.
  final String orderNumber;

  /// The transfer's number in the unified numbering (TR-1001), given by the API once sent.
  final String number;

  /// The mobile the money came from (01...), when the template reads it.
  final String phone;
  final String sender;
  final String channel;
  /// The amount in whole piasters, never a double.
  final int amountPiasters;
  final String reference;
  final DateTime receivedAt;
  final ReceiptState state;
  final String? orderId;

  String get key => '$channel|$reference';

  Receipt copyWith({ReceiptState? state, String? orderId, String? number, String? transferId, String? orderNumber, String? error}) => Receipt(
        sender: sender,
        channel: channel,
        amountPiasters: amountPiasters,
        reference: reference,
        receivedAt: receivedAt,
        state: state ?? this.state,
        orderId: orderId ?? this.orderId,
        phone: phone,
        number: number ?? this.number,
        transferId: transferId ?? this.transferId,
        orderNumber: orderNumber ?? this.orderNumber,
        suspect: suspect,
        error: error ?? this.error,
      );

  Map<String, Object?> toJson() => {
        'sender': sender,
        'channel': channel,
        'amountPiasters': amountPiasters,
        'reference': reference,
        'receivedAt': receivedAt.toIso8601String(),
        'state': state.name,
        'orderId': orderId,
        'phone': phone,
        'number': number,
        'transferId': transferId,
        'orderNumber': orderNumber,
        if (suspect) 'suspect': true,
        if (error.isNotEmpty) 'error': error,
      };

  factory Receipt.fromJson(Map m) => Receipt(
        sender: '${m['sender']}',
        channel: '${m['channel']}',
        // Receipts saved before piasters carried pounds as a double.
        amountPiasters: (m['amountPiasters'] as num?)?.toInt() ?? (((m['amount'] as num?) ?? 0) * 100).round(),
        reference: '${m['reference']}',
        receivedAt: DateTime.parse('${m['receivedAt']}'),
        state: ReceiptState.values.byName('${m['state']}'),
        orderId: m['orderId'] as String?,
        phone: '${m['phone'] ?? ''}',
        number: '${m['number'] ?? ''}',
        transferId: '${m['transferId'] ?? ''}',
        orderNumber: '${m['orderNumber'] ?? ''}',
        suspect: m['suspect'] == true,
        error: '${m['error'] ?? ''}',
      );
}

/// A message from a chosen sender that no template reads (the wording is new or changed).
class Unread {
  const Unread({required this.sender, required this.body, required this.receivedAt, this.center = '', this.source = 'sms', this.subId = -1, this.late = false});
  final String sender;
  final String body;
  final DateTime receivedAt;

  /// The network message center of an SMS ('' for a notification).
  final String center;
  final String source;

  /// The SIM an SMS arrived on (-1 for a notification or when the phone does not say).
  final int subId;

  /// Read from the phone's own SMS inbox, not as it arrived.
  final bool late;

  Map<String, Object> toJson() => {'sender': sender, 'body': body, 'receivedAt': receivedAt.toIso8601String(), 'center': center, 'source': source, 'subId': subId, if (late) 'late': true};
  factory Unread.fromJson(Map m) => Unread(
        sender: '${m['sender']}',
        body: '${m['body']}',
        receivedAt: DateTime.parse('${m['receivedAt']}'),
        center: '${m['center'] ?? ''}',
        source: '${m['source'] ?? 'sms'}',
        subId: (m['subId'] as num?)?.toInt() ?? -1,
        late: m['late'] == true,
      );
}

/// The receipts holding [query] in the amount, the transaction, transfer or order number, the mobile
/// or the sender. An empty query finds all; Arabic digits are read as English ones.
List<Receipt> findReceipts(List<Receipt> all, String query) {
  final q = latinDigits(query).trim().toLowerCase();
  return all
      .where((r) => [formatAmount(r.amountPiasters), formatAmount(r.amountPiasters).replaceAll(',', ''), r.reference, r.number, r.orderNumber, r.phone, r.sender].any((v) => v.toLowerCase().contains(q)))
      .toList();
}

class ReceiptLog {
  static const _receiptsKey = 'coco_receipts';
  static const _unreadKey = 'coco_unread';
  static const _seenKey = 'coco_sms_seen';
  static const _max = 300;

  List<Receipt> receipts = [];
  List<Unread> unread = [];

  /// Up to when the phone's own SMS inbox was read; set at the first pass, so nothing older than
  /// the sign-in is ever read. null only before that pass.
  DateTime? seenTo;

  /// Reads both lists fresh from the phone (the other isolate may have written them).
  static Future<ReceiptLog> load() async {
    final p = await SharedPreferences.getInstance();
    await p.reload();
    final log = ReceiptLog();
    // One damaged entry (an interrupted write, a shape from another version) is dropped;
    // it must never stop the reader from reading every later receipt.
    List<T> entries<T>(String? raw, T Function(Map) read) {
      if (raw == null) return [];
      try {
        return [
          for (final m in jsonDecode(raw) as List)
            if (m is Map)
              ...() {
                try {
                  return [read(m)];
                } catch (_) {
                  return <T>[];
                }
              }(),
        ];
      } catch (_) {
        return [];
      }
    }

    log.receipts = entries(p.getString(_receiptsKey), Receipt.fromJson);
    log.unread = entries(p.getString(_unreadKey), Unread.fromJson);
    final seen = p.getInt(_seenKey);
    log.seenTo = seen == null ? null : DateTime.fromMillisecondsSinceEpoch(seen);
    return log;
  }

  Future<void> save() async {
    final p = await SharedPreferences.getInstance();
    receipts.sort((a, b) => b.receivedAt.compareTo(a.receivedAt));
    // The oldest are dropped past the limit, but never one that was not sent yet (a transfer the
    // store has not seen would be lost).
    if (receipts.length > _max) {
      final keep = receipts.sublist(0, _max);
      keep.addAll(receipts.sublist(_max).where((r) => r.state == ReceiptState.waiting));
      receipts = keep;
    }
    if (unread.length > _max) unread = unread.sublist(unread.length - _max);
    await p.setString(_receiptsKey, jsonEncode(receipts.map((x) => x.toJson()).toList()));
    await p.setString(_unreadKey, jsonEncode(unread.map((x) => x.toJson()).toList()));
    if (seenTo != null) await p.setInt(_seenKey, seenTo!.millisecondsSinceEpoch);
  }

  static Future<void> clear() async {
    final p = await SharedPreferences.getInstance();
    await p.remove(_receiptsKey);
    await p.remove(_unreadKey);
    await p.remove(_seenKey);
  }
}

/// An amount in piasters as shown in the app, like the dashboard's formatMoney without the
/// currency: thousands separated, piasters only when there are any (450, 1,250.50).
String formatAmount(int piasters) {
  final sign = piasters < 0 ? '-' : '';
  final abs = piasters.abs();
  final whole = '${abs ~/ 100}';
  final grouped = whole.replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');
  final frac = abs % 100;
  return frac == 0 ? '$sign$grouped' : '$sign$grouped.${frac.toString().padLeft(2, '0')}';
}

/// The payment app a sender belongs to (the API's integration id), from its name.
String channelOf(String sender, {String fallback = 'vodafone_cash'}) {
  final s = sender.toLowerCase();
  if (s.contains('insta')) return 'instapay';
  if (s.contains('etisalat') || s.contains('e&')) return 'etisalat_cash';
  if (s.contains('orange')) return 'orange_money';
  if (s.contains('vf') || s.contains('vodafone')) return 'vodafone_cash';
  return fallback.isEmpty ? 'vodafone_cash' : fallback;
}
