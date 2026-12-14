import 'dart:convert';

import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:http/http.dart' as http;

/// The CoCo Orders API (services/api), the same one the dashboard uses. Change it with
/// `--dart-define=COCO_API=http://10.0.2.2:8080/api/v1` for a local API on the Android emulator.
const apiBase = String.fromEnvironment('COCO_API', defaultValue: 'https://dashboard.cocoorders.com/api/v1');

/// The API address must be https: the phone sends its device key and the merchant's password
/// to it, so a plain http address from a build flag would hand both to the network. The only
/// exception is a local API in a debug build (the emulator, this computer).
bool apiBaseAllowed(String base, {bool debug = kDebugMode}) {
  final uri = Uri.tryParse(base);
  if (uri == null || uri.host.isEmpty) return false;
  if (uri.scheme == 'https') return true;
  const local = {'localhost', '127.0.0.1', '10.0.2.2'};
  return debug && uri.scheme == 'http' && local.contains(uri.host);
}

/// This app's version, sent with the phone's report (keep it equal to pubspec.yaml).
const appVersion = '0.1.0';

/// An error the API answered with ({error, code, fields}); [message] is already Arabic.
class ApiError implements Exception {
  ApiError(this.message, {this.code = '', this.fields = const {}, this.status = 0});
  final String message;
  final String code;

  /// The HTTP status, 0 when the server never answered (no internet, timeout).
  final int status;
  final Map<String, String> fields;
  @override
  String toString() => message;
}

class ApiClient {
  ApiClient({http.Client? client}) : _http = client ?? http.Client() {
    if (!apiBaseAllowed(apiBase)) {
      throw StateError('COCO_API must be an https address.');
    }
  }
  final http.Client _http;
  /// The Authorization header: "Bearer <sign-in token>" or "Device <phone key>".
  String? authorization;

  Future<Map<String, dynamic>> post(String path, Map<String, dynamic> body) =>
      _send(() => _http.post(Uri.parse('$apiBase$path'), headers: _headers(), body: jsonEncode(body)));

  Future<Map<String, dynamic>> put(String path, Map<String, dynamic> body) =>
      _send(() => _http.put(Uri.parse('$apiBase$path'), headers: _headers(), body: jsonEncode(body)));

  Future<Map<String, dynamic>> delete(String path) => _send(() => _http.delete(Uri.parse('$apiBase$path'), headers: _headers()));

  Future<Map<String, dynamic>> get(String path) => _send(() => _http.get(Uri.parse('$apiBase$path'), headers: _headers()));

  Map<String, String> _headers() => {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        if (authorization != null) 'Authorization': authorization!,
      };

  Future<Map<String, dynamic>> _send(Future<http.Response> Function() call) async {
    final http.Response res;
    try {
      res = await call().timeout(const Duration(seconds: 20));
    } catch (_) {
      throw ApiError('تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم حاول مجددًا.', code: 'network');
    }
    Object? body;
    try {
      body = res.body.isEmpty ? null : jsonDecode(utf8.decode(res.bodyBytes));
    } catch (_) {
      body = null;
    }
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return body is Map<String, dynamic> ? body : {'data': body};
    }
    if (body is Map<String, dynamic> && body['error'] is String) {
      final rawFields = body['fields'];
      final fields = rawFields is Map ? rawFields.map((k, v) => MapEntry('$k', '$v')) : const <String, String>{};
      throw ApiError(body['error'] as String, code: '${body['code'] ?? ''}', fields: fields, status: res.statusCode);
    }
    throw ApiError(res.statusCode >= 500 ? 'الخادم لا يرد الآن. ستُحاول الرسائل مرة أخرى.' : 'حدث خطأ غير متوقع.',
        code: 'internal_error', status: res.statusCode);
  }
}
