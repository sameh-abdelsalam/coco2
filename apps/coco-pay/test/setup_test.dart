import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:coco_pay/api/api_client.dart';
import 'package:coco_pay/setup/device.dart';
import 'package:coco_pay/setup/setup_store.dart';
import 'package:coco_pay/templates/receipt_template.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakeApi extends ApiClient {
  _FakeApi({this.fail = false});
  final bool fail;
  var puts = 0;

  @override
  Future<Map<String, dynamic>> put(String path, Map<String, dynamic> body) async {
    puts++;
    if (fail) throw ApiError('لا اتصال', code: 'network');
    return {};
  }
}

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

  test('a phone with an unchanged setup does not overwrite the server setup on start', () async {
    SharedPreferences.setMockInitialValues({'coco_setup_dirty': false});
    final api = _FakeApi()..authorization = 'Device k';
    final setup = SetupStore()
      ..api = api
      ..senders = const ['VF-Cash'];
    await setup.syncWithServer();
    expect(api.puts, 0);
  });

  test('a setup changed offline is pushed on the next start, then marked clean', () async {
    SharedPreferences.setMockInitialValues({'coco_setup_dirty': true});
    final api = _FakeApi()..authorization = 'Device k';
    final setup = SetupStore()
      ..api = api
      ..senders = const ['VF-Cash'];
    await setup.syncWithServer();
    expect(api.puts, 1);
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    expect(prefs.getBool('coco_setup_dirty'), isFalse);
  });

  test('a failed push stays marked changed', () async {
    SharedPreferences.setMockInitialValues({});
    final api = _FakeApi(fail: true)..authorization = 'Device k';
    final setup = SetupStore()
      ..api = api
      ..senders = const ['VF-Cash'];
    await setup.push();
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    expect(prefs.getBool('coco_setup_dirty'), isTrue);
  });

  test('choosing senders tells the phone side, so other messages are never queued', () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    SharedPreferences.setMockInitialValues({});
    final calls = <(String, Object?)>[];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('coco/device'),
      (call) async {
        calls.add((call.method, call.arguments));
        return null;
      },
    );
    final setup = SetupStore();
    await setup.chooseSenders(const ['VF-Cash']);
    expect(calls.single.$1, 'setSenders');
    expect((calls.single.$2 as Map)['senders'], ['VF-Cash']);
  });

  test('ready needs a template for every chosen sender, not just any template', () {
    const body = 'تم استلام تحويل لحظي بمبلغ 300.00 جنيه على حسابك. رقم المرجع 5566778899 بتاريخ 04/12';
    final t = tokenize(body);
    final setup = SetupStore()..senders = const ['VF-Cash', 'InstaPay'];
    setup.templates = [ReceiptTemplate.fromTaps('InstaPay', body, t.indexOf('300.00'), t.indexOf('5566778899'))!];
    expect(setup.templatesDone, isFalse);
    expect(setup.sendersWithoutTemplate, ['VF-Cash']);
    setup.senders = const ['InstaPay'];
    expect(setup.templatesDone, isTrue);
  });
}
