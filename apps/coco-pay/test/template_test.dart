import 'package:flutter_test/flutter_test.dart';
import 'package:coco_pay/templates/receipt_template.dart';

void main() {
  const a = 'تم استلام مبلغ 450.00 جنيه من 01012345678 احمد علي. رقم العملية 012345678901 رصيدك الحالي 1,250.50 جنيه';
  const b = 'تم استلام مبلغ ١٬٢٠٠٫٠٠ جنيه من 01198765432 محمد السيد حسن. رقم العملية 998877665544 رصيدك الحالي 2,450.50 جنيه';
  // InstaPay and bank messages carry no mobile number.
  const ip = 'تم استلام تحويل لحظي بمبلغ 300.00 جنيه على حسابك. رقم المرجع 5566778899 بتاريخ 04/12';
  const ip2 = 'تم استلام تحويل لحظي بمبلغ 75.50 جنيه على حسابك. رقم المرجع 1122334455 بتاريخ 05/12';

  ReceiptTemplate wallet([String center = '']) {
    final ta = tokenize(a);
    return ReceiptTemplate.fromTaps('VF-Cash', a, ta.indexOf('450.00'), ta.indexOf('012345678901'), ta.indexOf('01012345678'), center)!;
  }

  test('a template made from one receipt reads another with a longer name and other numbers', () {
    final r = wallet().read(b)!;
    expect(r.amountPiasters, 120000);
    expect(r.reference, '998877665544');
    expect(r.phone, '01198765432');
  });

  test('changed wording needs marking again; another sender is never read', () {
    final tpl = wallet();
    expect(tpl.read('You received EGP 300 from 01012345678. Ref 556677889900'), isNull);
    expect(readWith([tpl], 'InstaPay', b), isNull);
    expect(readWith([tpl], 'VF-Cash', b)!.reference, '998877665544');
  });

  test('a balance enquiry or an offer from the same sender is not read as a transfer', () {
    final tpl = wallet();
    expect(tpl.read('رصيدك الحالي 1,250.50 جنيه. رقم العملية 012345678901 شكرا لاستخدامك فودافون كاش'), isNull);
    expect(tpl.read('عرض خاص: استلم مبلغ 50 جنيه هدية عند تحويل 500 جنيه. كود العرض 123456 لمدة 3 ايام'), isNull);
  });

  test('a skipped wording is dropped, not left for marking', () {
    const offer = 'عرض خاص: استلم مبلغ 50 جنيه هدية عند تحويل 500 جنيه. كود العرض 123456 لمدة 3 ايام';
    final list = [wallet(), ReceiptTemplate.skip('VF-Cash', offer)];
    final hit = matchWith(list, 'VF-Cash', offer.replaceAll('50', '70'))!;
    expect(hit.read, isNull);
    expect(hit.template.ignore, isTrue);
    expect(matchWith(list, 'VF-Cash', b)!.read!.amountPiasters, 120000);
    expect(matchWith(list, 'VF-Cash', 'رسالة جديدة تماما 100'), isNull);
  });

  test('a wallet message needs its mobile marked; InstaPay needs amount and number only', () {
    final ta = tokenize(a);
    expect(ReceiptTemplate.fromTaps('VF-Cash', a, ta.indexOf('450.00'), ta.indexOf('012345678901')), isNull);
    final ti = tokenize(ip);
    final tpl = ReceiptTemplate.fromTaps('InstaPay', ip, ti.indexOf('300.00'), ti.indexOf('5566778899'))!;
    final r = tpl.read(ip2)!;
    expect(r.amountPiasters, 7550);
    expect(r.reference, '1122334455');
    expect(r.phone, '');
  });

  test('a tapped word without a number makes no template', () {
    final ta = tokenize(a);
    expect(ReceiptTemplate.fromTaps('VF-Cash', a, ta.indexOf('مبلغ'), ta.indexOf('012345678901'), ta.indexOf('01012345678')), isNull);
  });

  test('templates survive saving, with wording and message center', () {
    final back = ReceiptTemplate.fromJson(wallet('+201000000000').toJson());
    expect(back.read(b)!.amountPiasters, 120000);
    expect(back.center, '+201000000000');
    expect(back.words, isNotEmpty);
    expect(phoneOf('+201035036657.'), '01035036657');
  });

  test('a template saved before the whole-wording rule still reads by its anchors', () {
    final json = wallet().toJson()..remove('words');
    expect(ReceiptTemplate.fromJson(json).read(b)!.reference, '998877665544');
    expect(ReceiptTemplate.fromJson(json).outdated, isTrue);
    expect(wallet().outdated, isFalse);
  });

  test('a short notification is read when the payer name is longer', () {
    const n1 = 'تم استلام 300.00 جنيه من Ahmed Ali. رقم العملية 5566778899';
    const n2 = 'تم استلام 75.00 جنيه من Mohamed Hassan Saad. رقم العملية 1122334455';
    final t = tokenize(n1);
    final tpl = ReceiptTemplate.fromTaps('InstaPay', n1, t.indexOf('300.00'), t.indexOf('5566778899'))!;
    expect(tpl.read(n2)!.reference, '1122334455');
  });

  test('a skipped wording made of numbers only skips nothing else', () {
    final list = [ReceiptTemplate.skip('VF-Cash', '123456 01/12 50.00')];
    expect(matchWith(list, 'VF-Cash', 'صياغة جديدة لرسالة تحويل 100'), isNull);
  });

  test('a long reference starting 01 is never truncated into a mobile', () {
    expect(phoneOf('012345678901'), isNull);
    expect(phoneOf('+2010123456789'), isNull);
    expect(phoneOf('01012345678.'), '01012345678');
    expect(hasPhone('رقم العملية 012345678901'), isFalse);
  });

  test('the newest marking wins: a skipped wording beats an older receipt template', () {
    const offer = 'تم استلام مبلغ 50.00 جنيه من 01012345678 احمد علي. رقم العملية 012345678901 رصيدك الحالي 1,250.50 جنيه';
    // The wallet template reads this wording as a receipt...
    expect(wallet().read(offer), isNotNull);
    // ...until the merchant marks the same wording "not a transfer" afterwards.
    final list = [wallet(), ReceiptTemplate.skip('VF-Cash', offer)];
    expect(matchWith(list, 'VF-Cash', offer)!.read, isNull);
  });

  test('amounts read as exact piasters, never a rounded or inflated double', () {
    expect(piastersOf('450.00جنيه'), 45000);
    expect(piastersOf('1,250.50'), 125050);
    expect(piastersOf('75.5'), 7550);
    expect(piastersOf('٠٫٥٠'), 50);
    // A comma decimal would inflate 450.50 to 45050 pounds; a third decimal would round.
    expect(piastersOf('450,50'), isNull);
    expect(piastersOf('450.555'), isNull);
    expect(piastersOf('1.250.000'), isNull);
    expect(piastersOf('0.00'), isNull);
    expect(piastersOf('-450.00'), isNull);
    expect(piastersOf('جنيه'), isNull);
  });

  test('a wallet wording without the sender mobile waits for marking', () {
    final noPhone = a.replaceAll('01012345678', 'احمد');
    expect(wallet().read(noPhone), isNull);
  });

  test('message centers match whatever way they are written', () {
    expect(sameCenter('+201000000123', '00201000000123'), isTrue);
    expect(sameCenter('+201000000123', '201000000123'), isTrue);
    expect(sameCenter('+201000000123', '+447700900123'), isFalse);
    expect(sameCenter('', '+447700900123'), isTrue); // no center saved: cannot check
    expect(sameCenter('+201000000123', ''), isTrue); // the phone reports none
  });
}
