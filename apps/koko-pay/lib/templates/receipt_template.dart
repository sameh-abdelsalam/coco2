// A receipt template: how to find the amount and the transaction number in a wallet's messages
// (owner, 2026-11-26). The merchant taps the amount and the number on one real receipt; the words
// right before and after each are kept as anchors, so the same wording read later gives both values
// even when the name, the date or the balance in the message change. When the company changes its
// wording the anchors no longer match and the message waits for the merchant to mark it again.

/// Arabic-Indic and Persian digits as Latin digits, so every number reads the same.
String latinDigits(String s) {
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  final b = StringBuffer();
  for (final ch in s.runes.map(String.fromCharCode)) {
    final a = arabic.indexOf(ch);
    final p = persian.indexOf(ch);
    b.write(a >= 0 ? '$a' : (p >= 0 ? '$p' : ch));
  }
  return b.toString().replaceAll('٫', '.').replaceAll('٬', ',');
}

/// The words of a message, digits made Latin.
List<String> tokenize(String text) => latinDigits(text).split(RegExp(r'\s+')).where((t) => t.isNotEmpty).toList();

final _digit = RegExp(r'\d');
final _amount = RegExp(r'\d[\d,]*(?:\.\d+)?');
final _ref = RegExp(r'[A-Za-z0-9]*\d[A-Za-z0-9]*');

/// The number inside a token ("450.00جنيه" gives 450.00), or null.
double? amountOf(String token) {
  final m = _amount.firstMatch(latinDigits(token));
  return m == null ? null : double.tryParse(m[0]!.replaceAll(',', ''));
}

/// The transaction number inside a token ("رقم:123456789." gives 123456789), or null.
String? refOf(String token) {
  final m = _ref.firstMatch(latinDigits(token));
  return m == null || m[0]!.length < 4 ? null : m[0];
}

/// The words around a marked value. A word with a digit (a date, a balance) matches any word with
/// a digit; other words must be the same.
class Anchor {
  const Anchor({required this.before, required this.after});
  final List<String> before;
  final List<String> after;

  static const _span = 2;

  factory Anchor.at(List<String> tokens, int i) => Anchor(
        before: tokens.sublist((i - _span).clamp(0, tokens.length), i),
        after: tokens.sublist(i + 1, (i + 1 + _span).clamp(0, tokens.length)),
      );

  static bool _same(String a, String b) => _digit.hasMatch(a) ? _digit.hasMatch(b) : a == b;

  bool fitsAt(List<String> tokens, int i) {
    if (i - before.length < 0) return false;
    for (var k = 0; k < before.length; k++) {
      if (!_same(before[k], tokens[i - before.length + k])) return false;
    }
    for (var k = 0; k < after.length; k++) {
      if (i + 1 + k >= tokens.length || !_same(after[k], tokens[i + 1 + k])) return false;
    }
    return true;
  }

  Map<String, Object> toJson() => {'before': before, 'after': after};
  factory Anchor.fromJson(Map m) => Anchor(before: List<String>.from(m['before'] as List), after: List<String>.from(m['after'] as List));
}

/// What a template read from a message.
class ReadReceipt {
  const ReadReceipt(this.amount, this.reference, [this.phone = '']);
  final double amount;
  final String reference;

  /// The mobile the money came from (01...), when the template marks it; "" otherwise.
  final String phone;
}

final _phone = RegExp(r'(?:\+?20|0)?1[0125]\d{8}');

/// The mobile number inside a token (+201012345678 or 01012345678 give 01012345678), or null.
String? phoneOf(String token) {
  final m = _phone.firstMatch(latinDigits(token));
  if (m == null) return null;
  final d = m[0]!.replaceAll('+', '');
  return '0${d.substring(d.length - 10)}';
}

class ReceiptTemplate {
  const ReceiptTemplate({required this.sender, required this.amount, required this.reference, required this.sample, this.phone});
  final String sender;
  final Anchor amount;
  final Anchor reference;

  /// Where the sender's mobile is (optional): lets the API match by the customer's own number.
  final Anchor? phone;

  /// The receipt it was made from, shown in Settings > message templates.
  final String sample;

  /// Builds a template from the tapped words; null when a tapped word holds no amount or number.
  static ReceiptTemplate? fromTaps(String sender, String message, int amountAt, int refAt, [int? phoneAt]) {
    final t = tokenize(message);
    if (amountAt == refAt || amountAt >= t.length || refAt >= t.length) return null;
    if (amountOf(t[amountAt]) == null || refOf(t[refAt]) == null) return null;
    final p = phoneAt != null && phoneAt < t.length && phoneOf(t[phoneAt]) != null ? Anchor(before: Anchor.at(t, phoneAt).before, after: const []) // a name usually follows it
        : null;
    return ReceiptTemplate(sender: sender, amount: Anchor.at(t, amountAt), reference: Anchor.at(t, refAt), sample: message, phone: p);
  }

  /// Reads a message, or null when its wording does not fit this template.
  ReadReceipt? read(String message) {
    final t = tokenize(message);
    double? value;
    String? ref;
    String? from;
    for (var i = 0; i < t.length; i++) {
      if (value == null && amount.fitsAt(t, i)) value = amountOf(t[i]);
      if (ref == null && reference.fitsAt(t, i)) ref = refOf(t[i]);
      if (from == null && phone != null && phone!.fitsAt(t, i)) from = phoneOf(t[i]);
    }
    return value == null || ref == null ? null : ReadReceipt(value, ref, from ?? '');
  }

  Map<String, Object> toJson() => {
        'sender': sender,
        'amount': amount.toJson(),
        'reference': reference.toJson(),
        'sample': sample,
        if (phone != null) 'phone': phone!.toJson(),
      };
  factory ReceiptTemplate.fromJson(Map m) => ReceiptTemplate(
        sender: '${m['sender']}',
        amount: Anchor.fromJson(m['amount'] as Map),
        reference: Anchor.fromJson(m['reference'] as Map),
        sample: '${m['sample'] ?? ''}',
        phone: m['phone'] == null ? null : Anchor.fromJson(m['phone'] as Map),
      );
}

/// Reads a message with the sender's templates (newest first); null means it needs marking.
ReadReceipt? readWith(List<ReceiptTemplate> templates, String sender, String message) {
  for (final tpl in templates.reversed) {
    if (tpl.sender != sender) continue;
    final r = tpl.read(message);
    if (r != null) return r;
  }
  return null;
}
