import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:koko_pay/text/tatweel.dart';
import 'package:koko_pay/widgets/floating_nav.dart';
import 'package:koko_pay/widgets/koko_sheet.dart';

void main() {
  test('a tatweel at every joining place', () {
    expect(tatweel('الإعدادات'), 'الإعـدادات');
    expect(tatweel('تم'), 'تم');
    expect(tatweel('تسجيل الدخول'), 'تـسـجـيـل الـدخـول');
    expect(tatweel('كوكو'), 'كـوكـو');
  });

  testWidgets('the sheet shows its title, message and button', (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(body: KokoSheet(tone: SheetTone.success, title: 'تم تسجيل الدخول', message: 'مرحبًا', action: 'متابعة')),
    ));
    expect(find.text(tatweel('تم تسجيل الدخول')), findsOneWidget);
    expect(find.text(tatweel('متابعة')), findsOneWidget);
  });

  testWidgets('the floating bar reports the tapped tab', (tester) async {
    var tapped = -1;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        bottomNavigationBar: FloatingNav(
          items: const [NavItem(Icons.home, 'الرئيسية'), NavItem(Icons.settings, 'الإعدادات')],
          index: 0,
          onTap: (i) => tapped = i,
        ),
      ),
    ));
    await tester.tap(find.text(tatweel('الإعدادات')));
    expect(tapped, 1);
  });
}

