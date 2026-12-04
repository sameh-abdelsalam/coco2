import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:koko_pay/onboarding/intro_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('next walks the four screens, then the last button closes the intro', (tester) async {
    SharedPreferences.setMockInitialValues({});
    var done = 0;
    await tester.pumpWidget(MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: IntroScreen(onDone: () => done++))));
    await tester.pumpAndSettle();
    for (var i = 0; i < 3; i++) {
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
    }
    expect(find.text('بياناتك في أمان'), findsOneWidget);
    await tester.tap(find.text('يلا نبدأ'));
    expect(done, 1);
  });

  testWidgets("don't show again is remembered", (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(MaterialApp(home: IntroScreen(onDone: () {})));
    await tester.pumpAndSettle();
    await tester.tap(find.text('متظهرش تاني'));
    await tester.pumpAndSettle();
    expect(await introHidden(), isTrue);
  });
}
