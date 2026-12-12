import 'package:flutter_test/flutter_test.dart';
import 'package:coco_pay/api/api_client.dart';
import 'package:coco_pay/reader/background.dart';
import 'package:coco_pay/reader/receipts.dart';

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
}
