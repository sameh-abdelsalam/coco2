import 'package:flutter_test/flutter_test.dart';
import 'package:coco_pay/api/api_client.dart';

void main() {
  test('the API address must be https, local http only in debug', () {
    expect(apiBaseAllowed('https://dashboard.cocoorders.com/api/v1', debug: false), isTrue);
    expect(apiBaseAllowed('http://dashboard.cocoorders.com/api/v1', debug: false), isFalse);
    expect(apiBaseAllowed('http://10.0.2.2:8080/api/v1', debug: false), isFalse);
    expect(apiBaseAllowed('http://10.0.2.2:8080/api/v1', debug: true), isTrue);
    expect(apiBaseAllowed('http://192.168.1.5:8080/api/v1', debug: true), isFalse);
    expect(apiBaseAllowed('not an address', debug: true), isFalse);
    expect(apiBaseAllowed('', debug: true), isFalse);
  });
}
