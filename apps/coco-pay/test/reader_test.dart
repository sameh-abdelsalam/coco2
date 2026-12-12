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
}
