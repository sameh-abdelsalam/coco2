import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:coco_pay/widgets/floating_nav.dart';
import 'package:coco_pay/widgets/coco_sheet.dart';

void main() {
  testWidgets('the sheet shows its title, message and button', (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(body: CocoSheet(tone: SheetTone.success, title: 'تم تسجيل الدخول', message: 'مرحبًا', action: 'متابعة')),
    ));
    expect(find.text('تم تسجيل الدخول'), findsOneWidget);
    expect(find.text('متابعة'), findsOneWidget);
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
    await tester.tap(find.text('الإعدادات'));
    expect(tapped, 1);
  });
}

