import 'package:flutter_test/flutter_test.dart';
import 'package:coco_pay/api/api_client.dart';
import 'package:coco_pay/reader/background.dart';
import 'package:coco_pay/reader/receipts.dart';
import 'package:coco_pay/setup/setup_store.dart';
import 'package:coco_pay/templates/receipt_template.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FailingApi extends ApiClient {
  _FailingApi(this.error);
  final ApiError error;
  var posts = 0;

  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body) async {
    posts++;
    throw error;
  }

  @override
  Future<Map<String, dynamic>> put(String path, Map<String, dynamic> body) async => {};

  @override
  Future<Map<String, dynamic>> get(String path) async => {'data': []};
}

Receipt _waiting(String ref) => Receipt(
      sender: 'VF-Cash',
      channel: 'vodafone_cash',
      amountPiasters: 45000,
      reference: ref,
      receivedAt: DateTime.utc(2026, 12, 12),
      state: ReceiptState.waiting,
    );

void main() {
  test('each sender maps to its payment app', () {
    expect(channelOf('VF-Cash'), 'vodafone_cash');
    expect(channelOf('InstaPay'), 'instapay');
    expect(channelOf('Etisalat'), 'etisalat_cash');
    expect(channelOf('CIB', fallback: 'instapay'), 'instapay');
  });

  test('a receipt keeps its state through saving', () {
    final r = Receipt(sender: 'VF-Cash', channel: 'vodafone_cash', amountPiasters: 45050, reference: '123456789', receivedAt: DateTime.utc(2026, 11, 26, 10), state: ReceiptState.matched, orderId: 'o1');
    final back = Receipt.fromJson(r.toJson());
    expect(back.state, ReceiptState.matched);
    expect(back.key, 'vodafone_cash|123456789');
    expect(back.amountPiasters, 45050);
    expect(formatAmount(45050), '450.50');
    expect(formatAmount(45005), '450.05');
    expect(formatAmount(45000), '450');
    expect(formatAmount(125050), '1,250.50');
    expect(formatAmount(-50), '-0.50');
    // A receipt saved before piasters (pounds as a double) still loads exact.
    final legacy = Receipt.fromJson({...r.toJson(), 'amount': 450.5}..remove('amountPiasters'));
    expect(legacy.amountPiasters, 45050);
  });

  test('a receipt the server calls incomplete fails once with its reason, the next still sends', () async {
    final api = _FailingApi(ApiError('راجع الحقول المطلوبة.', code: 'validation', fields: {'transfer': 'رسالة التحويل ناقصة.'}, status: 422));
    final log = ReceiptLog()..receipts = [_waiting('111'), _waiting('222')];
    await Reader(api: api, readAuth: () async => 'Device k').sendWaiting(log);
    expect(api.posts, 2);
    expect(log.receipts.every((r) => r.state == ReceiptState.failed), isTrue);
    expect(log.receipts.first.error, 'رسالة التحويل ناقصة.');
  });

  test('a stopped subscription keeps receipts waiting with the reason, and stops the pass', () async {
    final api = _FailingApi(ApiError('انتهى الاشتراك.', code: 'subscription_ended', status: 402));
    final log = ReceiptLog()..receipts = [_waiting('111'), _waiting('222')];
    await Reader(api: api, readAuth: () async => 'Device k').sendWaiting(log);
    expect(api.posts, 1);
    expect(log.receipts.first.state, ReceiptState.waiting);
    expect(log.receipts.first.error, 'انتهى الاشتراك.');
    expect(log.receipts.last.error, '');
  });

  test('an SMS on an unchosen SIM is kept suspect, and a bank notification is InstaPay', () {
    const body = 'تم استلام مبلغ 450.00 جنيه من 01012345678 احمد علي. رقم العملية 012345678901 رصيدك الحالي 1,250.50 جنيه';
    final t = tokenize(body);
    ReceiptTemplate tpl(String sender) =>
        ReceiptTemplate.fromTaps(sender, body, t.indexOf('450.00'), t.indexOf('012345678901'), t.indexOf('01012345678'))!;
    final setup = SetupStore()
      ..sims = const [ChosenSim(subId: 1, slot: 1, carrier: 'Vodafone', number: '01099999999', app: 'فودافون كاش', appId: 'vodafone_cash')]
      ..senders = const ['VF-Cash', 'CIB']
      ..templates = [tpl('VF-Cash'), tpl('CIB')];
    final log = ReceiptLog();
    final known = <String>{};
    final reader = Reader(readAuth: () async => null);
    // The wallet SIM was replaced: subId 9 is not the chosen SIM.
    expect(reader.takeReceipt(setup, log, known, Unread(sender: 'VF-Cash', body: body, receivedAt: DateTime.utc(2026), subId: 9), 'vodafone_cash'), isTrue);
    expect(log.receipts.single.suspect, isTrue);
    expect(log.receipts.single.channel, 'vodafone_cash');
    // A bank app notification never takes the wallet SIM's channel.
    expect(
      reader.takeReceipt(setup, log, known, Unread(sender: 'CIB', body: body, receivedAt: DateTime.utc(2026), source: 'notification'), 'vodafone_cash'),
      isTrue,
    );
    expect(log.receipts.last.channel, 'instapay');
    expect(log.receipts.last.suspect, isFalse);
  });

  test('a refused receipt is read again after its template is fixed', () {
    const body = 'تم استلام مبلغ 450.00 جنيه من 01012345678 احمد علي. رقم العملية 012345678901 رصيدك الحالي 1,250.50 جنيه';
    final t = tokenize(body);
    final setup = SetupStore()
      ..senders = const ['VF-Cash']
      ..templates = [ReceiptTemplate.fromTaps('VF-Cash', body, t.indexOf('450.00'), t.indexOf('012345678901'), t.indexOf('01012345678'))!];
    final log = ReceiptLog()
      ..receipts = [
        Receipt(
            sender: 'VF-Cash',
            channel: 'vodafone_cash',
            amountPiasters: 45000,
            reference: '012345678901',
            receivedAt: DateTime.utc(2026),
            state: ReceiptState.failed,
            error: 'refused'),
      ];
    final known = {for (final r in log.receipts) r.key};
    final reader = Reader(readAuth: () async => null);
    expect(reader.takeReceipt(setup, log, known, Unread(sender: 'VF-Cash', body: body, receivedAt: DateTime.utc(2026)), 'vodafone_cash'), isTrue);
    expect(log.receipts.single.state, ReceiptState.waiting);
    expect(log.receipts.single.error, '');
  });

  test('one damaged saved entry does not stop the log loading', () async {
    SharedPreferences.setMockInitialValues({
      'coco_receipts': '[{"sender":"VF-Cash","channel":"vodafone_cash","amountPiasters":45000,"reference":"111",'
          '"receivedAt":"2026-12-12T10:00:00Z","state":"waiting"},{"sender":1},"junk"]',
      'coco_unread': 'not json',
    });
    final log = await ReceiptLog.load();
    expect(log.receipts.single.reference, '111');
    expect(log.unread, isEmpty);
  });

  test('sent receipts are followed for a week, so a later manual match still shows', () {
    Receipt sent(String id, DateTime at) => Receipt(
          sender: 'VF-Cash',
          channel: 'vodafone_cash',
          amountPiasters: 45000,
          reference: id,
          receivedAt: at,
          state: ReceiptState.sent,
          transferId: id,
        );
    final now = DateTime.utc(2026, 12, 12, 12);
    final log = ReceiptLog()
      ..receipts = [
        sent('two-days', now.subtract(const Duration(days: 2))),
        sent('eight-days', now.subtract(const Duration(days: 8))),
        sent('today', now),
      ];
    expect(openReceiptIds(log, now), ['today', 'two-days']);
  });
}
