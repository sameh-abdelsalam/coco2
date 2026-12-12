import 'package:flutter_test/flutter_test.dart';
import 'package:coco_pay/setup/device.dart';

void main() {
  test('phone numbers are kept as 01...', () {
    expect(localPhone('+201012345678'), '01012345678');
    expect(localPhone('00201012345678'), '01012345678');
    expect(localPhone('1012345678'), '01012345678');
    expect(localPhone('010 1234 5678'), '01012345678');
    expect(localPhone('٠١٠١٢٣٤٥٦٧٨'), '01012345678');
    expect(localPhone('+٢٠ ١٠١٢٣٤٥٦٧٨'), '01012345678');
  });

  test('wallet senders are recognised', () {
    SmsSender s(String a, String b) => SmsSender(address: a, lastBody: b, lastDate: DateTime(2026), count: 1);
    expect(s('VF-Cash', 'anything').likelyWallet, isTrue);
    expect(s('InstaPay', '').likelyWallet, isTrue);
    expect(s('01099999999', 'تم استلام مبلغ 450 جنيه').likelyWallet, isTrue);
    expect(s('Talabat', 'Your order is on the way').likelyWallet, isFalse);
  });
}
