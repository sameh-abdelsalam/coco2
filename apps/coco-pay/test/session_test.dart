import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:coco_pay/api/api_client.dart';
import 'package:coco_pay/auth/session.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakeApi extends ApiClient {
  _FakeApi({this.tenantId = 'store-1', this.registerError});
  final String tenantId;
  final ApiError? registerError;
  final posts = <(String, Map<String, dynamic>)>[];

  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body) async {
    posts.add((path, body));
    if (path == '/auth/login') return {'token': 't1'};
    if (registerError != null) throw registerError!;
    return {'key': 'k1'};
  }

  @override
  Future<Map<String, dynamic>> get(String path) async => {
        'user': {'name': 'تاجر', 'phone': '01012345678', 'email': '', 'role': 'owner', 'tenantId': tenantId},
      };
}

void _mockStorage(Map<String, String> stored) {
  TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
    const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
    (call) async {
      final args = (call.arguments as Map).cast<String, dynamic>();
      if (call.method == 'write') stored['${args['key']}'] = '${args['value']}';
      if (call.method == 'read') return stored['${args['key']}'];
      if (call.method == 'delete') stored.remove('${args['key']}');
      return null;
    },
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('sign-in sends the mobile number the API expects, never an email', () async {
    SharedPreferences.setMockInitialValues({});
    final api = _FakeApi();
    _mockStorage({});
    final session = Session(api: api);
    await session.signIn('01012345678', 'secret');
    expect(api.posts.first.$1, '/auth/login');
    expect(api.posts.first.$2, {'phone': '01012345678', 'password': 'secret'});
  });

  test('the merchant keeps phone and store through saving', () {
    const m = Merchant(name: 'تاجر', email: '', role: 'owner', phone: '01012345678', tenantId: 'store-1');
    final back = Merchant.fromJson(m.toJson());
    expect(back.phone, '01012345678');
    expect(back.tenantId, 'store-1');
    // A merchant saved before phone sign-in still loads.
    expect(Merchant.fromJson({'name': 'تاجر', 'email': 'a@b.c', 'role': 'owner'}).phone, '');
  });

  test('signing in to another store drops the previous store setup on this phone', () async {
    SharedPreferences.setMockInitialValues({
      'coco_senders': ['VF-Cash'],
      'coco_receipts': '[]',
    });
    _mockStorage({
      'coco_auth': 'Device old',
      'coco_merchant': '{"name":"old","email":"","role":"owner","phone":"01111111111","tenantId":"store-1"}',
    });
    final session = Session(api: _FakeApi(tenantId: 'store-2'));
    await session.setup.load();
    expect(session.setup.senders, ['VF-Cash']);
    await session.signIn('01012345678', 'secret');
    expect(session.setup.senders, isEmpty);
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    expect(prefs.getStringList('coco_senders'), isNull);
  });

  test('the same mobile signing in to another store still drops the previous setup', () async {
    SharedPreferences.setMockInitialValues({
      'coco_senders': ['VF-Cash'],
      'coco_receipts': '[]',
    });
    _mockStorage({
      'coco_auth': 'Device old',
      'coco_merchant': '{"name":"old","email":"","role":"owner","phone":"01012345678","tenantId":"store-1"}',
    });
    final session = Session(api: _FakeApi(tenantId: 'store-2'));
    await session.setup.load();
    await session.signIn('01012345678', 'secret');
    expect(session.setup.senders, isEmpty);
  });

  test('a server error registering the phone stops sign-in instead of keeping a day token', () async {
    SharedPreferences.setMockInitialValues({});
    _mockStorage({});
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('coco/device'),
      (call) async => call.method == 'deviceName' ? 'Test Phone' : null,
    );
    final session = Session(api: _FakeApi(registerError: ApiError('الخادم لا يرد الآن.', code: 'internal_error', status: 500)));
    await expectLater(session.signIn('01012345678', 'secret'), throwsA(isA<ApiError>()));
    expect(session.signedIn, isFalse);
  });
}
