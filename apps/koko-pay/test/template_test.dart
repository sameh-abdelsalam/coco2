import 'package:flutter_test/flutter_test.dart';
import 'package:koko_pay/templates/receipt_template.dart';

void main() {
  const a = 'تم استلام مبلغ 450.00 جنيه من 01012345678 احمد علي. رقم العملية 012345678901 رصيدك الحالي 1,250.50 جنيه';
  const b = 'تم استلام مبلغ ١٬٢٠٠٫٠٠ جنيه من 01198765432 محمد السيد حسن. رقم العملية 998877665544 رصيدك الحالي 2,450.50 جنيه';

  test('a template made from one receipt reads another with a longer name and other numbers', () {
    final ta = tokenize(a);
    final tpl = ReceiptTemplate.fromTaps('VF-Cash', a, ta.indexOf('450.00'), ta.indexOf('012345678901'))!;
    final r = tpl.read(b)!;
    expect(r.amount, 1200.0);
    expect(r.reference, '998877665544');
  });

  test('changed wording needs marking again', () {
    final ta = tokenize(a);
    final tpl = ReceiptTemplate.fromTaps('VF-Cash', a, ta.indexOf('450.00'), ta.indexOf('012345678901'))!;
    expect(tpl.read('You received EGP 300 from 01012345678. Ref 556677889900'), isNull);
    expect(readWith([tpl], 'InstaPay', b), isNull); // another sender's template is never used
    expect(readWith([tpl], 'VF-Cash', b)!.reference, '998877665544');
  });

  test('a tapped word without a number makes no template', () {
    final ta = tokenize(a);
    expect(ReceiptTemplate.fromTaps('VF-Cash', a, ta.indexOf('مبلغ'), ta.indexOf('012345678901')), isNull);
  });

  test('the sender number is read when it was marked', () {
    final ta = tokenize(a);
    final tpl = ReceiptTemplate.fromTaps('VF-Cash', a, ta.indexOf('450.00'), ta.indexOf('012345678901'), ta.indexOf('01012345678'))!;
    expect(tpl.read(b)!.phone, '01198765432');
    expect(ReceiptTemplate.fromJson(tpl.toJson()).read(b)!.phone, '01198765432');
    expect(phoneOf('+201035036657.'), '01035036657');
  });

  test('templates survive saving', () {
    final ta = tokenize(a);
    final tpl = ReceiptTemplate.fromTaps('VF-Cash', a, ta.indexOf('450.00'), ta.indexOf('012345678901'))!;
    final back = ReceiptTemplate.fromJson(tpl.toJson());
    expect(back.read(b)!.amount, 1200.0);
  });
}

