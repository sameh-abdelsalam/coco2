import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:coco_pay/setup/senders_screen.dart';
import 'package:coco_pay/setup/setup_store.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('saving SMS senders never rewrites the chosen notification apps', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final calls = <String>[];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('coco/device'),
      (call) async {
        calls.add(call.method);
        return switch (call.method) {
          'smsSenders' => [
              {'address': 'VF-Cash', 'lastBody': 'تم الاستلام', 'lastDate': 0, 'count': 3},
            ],
          'notificationApps' => [
              {'package': 'com.instapay', 'label': 'InstaPay', 'chosen': true, 'icon': null},
            ],
          _ => null,
        };
      },
    );
    final setup = SetupStore()..senders = const ['VF-Cash', 'InstaPay'];
    await tester.pumpWidget(MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: SendersScreen(setup: setup))));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('حفظ'));
    await tester.pump(const Duration(milliseconds: 1300));
    await tester.pumpAndSettle();
    expect(calls, isNot(contains('chooseNotificationApps')));
    expect(setup.senders, containsAll(['VF-Cash', 'InstaPay']));
  });
}
