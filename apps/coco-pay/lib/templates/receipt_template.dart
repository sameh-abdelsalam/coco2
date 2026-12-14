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

/// The amount inside a token in whole piasters ("450.00جنيه" gives 45000), or null when the
/// token holds no exact amount. Money is never a double here: a third decimal, a comma that is
/// not a thousands separator ("450,50" would read as 45050 pounds), a negative or a zero amount
/// is refused, so the message waits for marking instead of confirming a wrong amount.
int? piastersOf(String token) {
  final t = latinDigits(token);
  final m = _amount.firstMatch(t);
  if (m == null) return null;
  if (m.start > 0 && t[m.start - 1] == '-') return null;
  final rest = t.substring(m.end);
  if (rest.length > 1 && (rest[0] == '.' || rest[0] == ',') && _digit.hasMatch(rest[1])) return null;
  final parts = m[0]!.split('.');
  if (parts.length > 2 || (parts.length == 2 && parts[1].length > 2)) return null;
  final groups = parts[0].split(',');
  if (groups.length > 1 && (groups.first.isEmpty || groups.first.length > 3 || groups.skip(1).any((g) => g.length != 3))) return null;
  final pounds = int.tryParse(groups.join());
  if (pounds == null) return null;
  final piasters = pounds * 100 + (parts.length == 2 ? int.parse(parts[1].padRight(2, '0')) : 0);
  return piasters > 0 ? piasters : null;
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
  const ReadReceipt(this.amountPiasters, this.reference, [this.phone = '']);

  /// The amount in whole piasters, never a double.
  final int amountPiasters;
  final String reference;

  /// The mobile the money came from (01...), when the template marks it; "" otherwise.
  final String phone;
}

final _phone = RegExp(r'(?:\+?20|0)?1[0125]\d{8}');

/// The mobile number inside a token (+201012345678 or 01012345678 give 01012345678), or null.
String? phoneOf(String token) {
  final t = latinDigits(token);
  for (final m in _phone.allMatches(t)) {
    // A longer digit run (a 12-digit reference starting 01...) is not a mobile: never truncate
    // it into one, or the receipt would carry a sender number nobody sent from.
    if (m.start > 0 && _digit.hasMatch(t[m.start - 1])) continue;
    if (m.end < t.length && _digit.hasMatch(t[m.end])) continue;
    final d = m[0]!.replaceAll('+', '');
    return '0${d.substring(d.length - 10)}';
  }
  return null;
}

/// The fixed words of a message (words without a digit): what a template compares as a whole.
List<String> wordsOf(String message) => tokenize(message).where((t) => !_digit.hasMatch(t)).toList();

/// How alike two wordings are, 0 to 1: the longest common run of words, measured on each wording
/// after leaving out up to 3 words (a third of it at most) for the payer's name, so a longer or
/// shorter name does not matter even in a short notification. Both sides must be alike, so a
/// balance enquiry or an offer from the same sender stays far.
double likeness(List<String> a, List<String> b) {
  if (a.isEmpty || b.isEmpty) return a.isEmpty && b.isEmpty ? 1 : 0;
  var prev = List<int>.filled(b.length + 1, 0);
  for (final x in a) {
    final cur = List<int>.filled(b.length + 1, 0);
    for (var j = 0; j < b.length; j++) {
      cur[j + 1] = x == b[j] ? prev[j] + 1 : (cur[j] > prev[j + 1] ? cur[j] : prev[j + 1]);
    }
    prev = cur;
  }
  final common = prev[b.length];
  double side(int n) => (common / (n - (n ~/ 3).clamp(0, 3))).clamp(0.0, 1.0);
  final x = side(a.length), y = side(b.length);
  return x < y ? x : y;
}

/// The least likeness for a message to count as the marked wording (owner, 2026-12-04).
const sameWording = 0.75;

class ReceiptTemplate {
  const ReceiptTemplate({
    required this.sender,
    required this.amount,
    required this.reference,
    required this.sample,
    this.phone,
    this.words = const [],
    this.ignore = false,
    this.center = '',
  });
  final String sender;
  final Anchor amount;
  final Anchor reference;

  /// Where the sender's mobile is: required when the receipt carries one (wallets), absent for
  /// InstaPay and bank messages, which carry none.
  final Anchor? phone;

  /// The receipt it was made from, shown in Settings > message templates.
  final String sample;

  /// The sample's fixed words; a message is read only when its wording is the same as a whole.
  /// Empty on templates saved before 2026-12-04 (anchors alone).
  final List<String> words;

  /// Marked "not a transfer message" (an offer, a balance enquiry): the same wording is skipped.
  final bool ignore;

  /// The network message center the sample SMS came through ('' for notifications). An SMS of this
  /// wording through another center may be forged: it is sent for the merchant's review.
  final String center;

  /// Builds a template from the tapped words; null when a tapped word holds no amount or number, or
  /// when the message carries a mobile number and none was tapped.
  static ReceiptTemplate? fromTaps(String sender, String message, int amountAt, int refAt, [int? phoneAt, String center = '']) {
    final t = tokenize(message);
    if (amountAt == refAt || amountAt < 0 || refAt < 0 || amountAt >= t.length || refAt >= t.length) return null;
    if (phoneAt != null && (phoneAt < 0 || phoneAt >= t.length || phoneAt == amountAt || phoneAt == refAt)) return null;
    if (piastersOf(t[amountAt]) == null || refOf(t[refAt]) == null) return null;
    final p = phoneAt != null && phoneOf(t[phoneAt]) != null ? Anchor(before: Anchor.at(t, phoneAt).before, after: const []) // a name usually follows it
        : null;
    if (p == null && hasPhone(message)) return null;
    return ReceiptTemplate(sender: sender, amount: Anchor.at(t, amountAt), reference: Anchor.at(t, refAt), sample: message, phone: p, words: wordsOf(message), center: center);
  }

  /// A wording to skip from now on ("not a transfer message").
  factory ReceiptTemplate.skip(String sender, String message) => ReceiptTemplate(
        sender: sender,
        amount: const Anchor(before: [], after: []),
        reference: const Anchor(before: [], after: []),
        sample: message,
        words: wordsOf(message),
        ignore: true,
      );

  /// Whether a message has this template's wording as a whole.
  /// A skipped wording with no words (a message of numbers and codes only) fits nothing, so it never
  /// swallows a sender's other messages.
  bool fits(String message) => words.isEmpty ? !ignore : likeness(words, wordsOf(message)) >= sameWording;

  /// Saved before the whole-wording rule (2026-12-04): reads by anchors only, to be marked again.
  bool get outdated => !ignore && words.isEmpty;

  /// Reads a message, or null when its wording does not fit this template.
  ReadReceipt? read(String message) {
    if (ignore || !fits(message)) return null;
    final t = tokenize(message);
    int? value;
    String? ref;
    String? from;
    final used = <int>{};
    for (var i = 0; i < t.length; i++) {
      // One word is one value: the amount, the number and the mobile never come from the
      // same token, however the anchors line up on a changed wording.
      if (value == null && !used.contains(i) && amount.fitsAt(t, i)) {
        value = piastersOf(t[i]);
        if (value != null) used.add(i);
      }
      if (ref == null && !used.contains(i) && reference.fitsAt(t, i)) {
        ref = refOf(t[i]);
        if (ref != null) used.add(i);
      }
      if (from == null && phone != null && !used.contains(i) && phone!.fitsAt(t, i)) {
        from = phoneOf(t[i]);
        if (from != null) used.add(i);
      }
    }
    // A wallet template that marked the sender's mobile must find it: a receipt without it
    // waits for marking instead of being sent as if the wallet carried no number.
    if (value == null || ref == null || (phone != null && from == null)) return null;
    return ReadReceipt(value, ref, from ?? '');
  }

  Map<String, Object> toJson() => {
        'sender': sender,
        'amount': amount.toJson(),
        'reference': reference.toJson(),
        'sample': sample,
        if (phone != null) 'phone': phone!.toJson(),
        if (words.isNotEmpty) 'words': words,
        if (ignore) 'ignore': true,
        if (center.isNotEmpty) 'center': center,
      };
  factory ReceiptTemplate.fromJson(Map m) => ReceiptTemplate(
        sender: '${m['sender']}',
        amount: Anchor.fromJson(m['amount'] as Map),
        reference: Anchor.fromJson(m['reference'] as Map),
        sample: '${m['sample'] ?? ''}',
        phone: m['phone'] == null ? null : Anchor.fromJson(m['phone'] as Map),
        words: List<String>.from(m['words'] as List? ?? const []),
        ignore: m['ignore'] == true,
        center: '${m['center'] ?? ''}',
      );
}

/// Whether a message carries a mobile number (wallet receipts do; InstaPay and banks do not).
bool hasPhone(String message) => tokenize(message).any((t) => phoneOf(t) != null);

/// What the sender's templates make of a message (newest first): a receipt read with its template,
/// a skipped wording (read == null), or null when it needs marking.
({ReceiptTemplate template, ReadReceipt? read})? matchWith(List<ReceiptTemplate> templates, String sender, String message) {
  // Newest first, skipped wordings included: when the merchant marks a wording "not a
  // transfer", that later decision wins over an older receipt template that also reads it.
  for (final tpl in templates.reversed) {
    if (tpl.sender != sender) continue;
    if (tpl.ignore) {
      if (tpl.fits(message)) return (template: tpl, read: null);
      continue;
    }
    final r = tpl.read(message);
    if (r != null) return (template: tpl, read: r);
  }
  return null;
}

/// The receipt the sender's templates read from a message, or null.
ReadReceipt? readWith(List<ReceiptTemplate> templates, String sender, String message) => matchWith(templates, sender, message)?.read;

/// Whether an SMS came through the template's network message center. The inbox and a live message
/// write the same center differently (+20..., 0020..., 20...), so the last 9 digits are compared.
/// A phone that reports no center for a live message cannot be checked: it is not marked suspect.
bool sameCenter(String template, String message) {
  String tail(String s) {
    final d = latinDigits(s).replaceAll(RegExp(r'\D'), '');
    return d.length > 9 ? d.substring(d.length - 9) : d;
  }

  final t = tail(template), m = tail(message);
  return t.isEmpty || m.isEmpty || t == m;
}
