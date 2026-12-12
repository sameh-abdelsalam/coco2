import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:coco_pay/api/api_client.dart';
import 'package:coco_pay/auth/session.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakeApi extends ApiClient {
  final posts = <(String, Map<String, dynamic>)>[];

  @override
  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body) async {
    posts.add((path, body));
    if (path == '/auth/login') return {'token': 't1'};
    return {'key': 'k1'};
  }

  @override
  Future<Map<String, dynamic>> get(String path) async => {
        'user': {'name': 'تاجر', 'phone': '01012345678', 'email': '', 'role': 'owner', 'tenantId': 'store-1'},
      };
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('sign-in sends the mobile number the API expects, never an email', () async {
    SharedPreferences.setMockInitialValues({});
    final api = _FakeApi();
    final stored = <String, String>{};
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
}
