import 'package:flutter_test/flutter_test.dart';
import 'package:coco_pay/reader/receipts.dart';

void main() {
  test('each sender maps to its payment app', () {
    expect(channelOf('VF-Cash'), 'vodafone_cash');
    expect(channelOf('InstaPay'), 'instapay');
    expect(channelOf('Etisalat'), 'etisalat_cash');
    expect(channelOf('CIB', fallback: 'instapay'), 'instapay');
  });

  test('a receipt keeps its state through saving', () {
    final r = Receipt(sender: 'VF-Cash', channel: 'vodafone_cash', amount: 450.5, reference: '123456789', receivedAt: DateTime.utc(2026, 11, 26, 10), state: ReceiptState.matched, orderId: 'o1');
    final back = Receipt.fromJson(r.toJson());
    expect(back.state, ReceiptState.matched);
    expect(back.key, 'vodafone_cash|123456789');
    expect(formatAmount(450.5), '450.50');
    expect(formatAmount(450), '450');
  });
}
