import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../api/api_client.dart';
import '../reader/receipts.dart';
import '../setup/permissions.dart';
import '../setup/setup_store.dart';

/// The phone's secure storage. On iPhone the key must be readable after the first unlock, not
/// only while unlocked, or the background reader could not send receipts from a locked phone.
const cocoSecureStorage = FlutterSecureStorage(
  iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock),
);

/// The signed-in merchant: the same account as the dashboard (POST /auth/login, GET /auth/me).
class Merchant {
  const Merchant({required this.name, required this.email, required this.role, this.phone = '', this.tenantId = ''});
  final String name;
  final String email;

  /// The sign-in mobile (01...); the account's identity since sign-in moved from email to phone.
  final String phone;

  /// The store this account belongs to, so a sign-in to another store never inherits this
  /// phone's setup or waiting receipts.
  final String tenantId;
  final String role;

  String get roleLabel => role == 'owner' ? 'مالك المتجر' : 'موظف';

  Map<String, String> toJson() => {'name': name, 'email': email, 'role': role, 'phone': phone, 'tenantId': tenantId};
  factory Merchant.fromJson(Map m) => Merchant(
        name: '${m['name'] ?? ''}',
        email: '${m['email'] ?? ''}',
        role: '${m['role'] ?? ''}',
        phone: '${m['phone'] ?? ''}',
        tenantId: '${m['tenantId'] ?? ''}',
      );
}

/// The phone's session. After the dashboard sign-in the phone registers itself and keeps its own
/// device key (POST /admin/pay-devices), which does not expire like the 24-hour sign-in token, so
/// the app stays signed in for good; only the owner revoking the phone, or signing out, ends it.
/// The key and the merchant are kept in the phone's secure storage, so the app opens offline too.
/// Signed in, the always-on service (CocoService.kt) runs with its permanent notification.
class Session extends ChangeNotifier {
  Session({ApiClient? api, FlutterSecureStorage? storage})
      : api = api ?? ApiClient(),
        _storage = storage ?? cocoSecureStorage;

  final ApiClient api;
  final FlutterSecureStorage _storage;
  static const _ch = MethodChannel('coco/device');
  static const _authKey = 'coco_auth';
  static const _merchantKey = 'coco_merchant';

  /// The wallet SIM and SMS senders chosen on this phone.
  final SetupStore setup = SetupStore();

  /// The phone permissions automatic confirmation needs.
  late final PermissionsState perms = _watchPerms();

  /// A changed setup may need another permission (notification access once an app is chosen).
  PermissionsState _watchPerms() {
    final p = PermissionsState();
    setup.addListener(p.refresh);
    return p;
  }

  /// True right after a sign-in, so the app opens the permissions page once.
  bool freshSignIn = false;

  Merchant? merchant;
  bool restoring = true;

  bool get signedIn => merchant != null;

  /// Opens the saved session at start. Without internet the saved merchant is used; only a key the
  /// API refuses (revoked phone, removed user) signs out.
  Future<void> restore() async {
    try {
      await setup.load();
      final auth = await _storage.read(key: _authKey);
      final saved = await _storage.read(key: _merchantKey);
      if (auth != null) {
        api.authorization = auth;
        merchant = saved == null ? null : _savedMerchant(saved);
        try {
          merchant = await _me();
          await _storage.write(key: _merchantKey, value: jsonEncode(merchant!.toJson()));
        } on ApiError catch (e) {
          if (e.code == 'device_revoked' || e.code == 'unauthorized') await _clear();
        }
        if (merchant != null) {
          await _upgradeToDeviceKey();
          setup.api = api;
          unawaited(setup.syncWithServer());
          _startService();
        }
      }
    } finally {
      restoring = false;
      notifyListeners();
    }
  }

  /// A phone signed in before the API had phone keys switches to its own key on the next start.
  Future<void> _upgradeToDeviceKey() async {
    if (!(api.authorization ?? '').startsWith('Bearer ')) return;
    try {
      await _registerPhone();
      await _storage.write(key: _authKey, value: api.authorization);
    } catch (_) {}
  }

  Future<void> _registerPhone() async {
    final name = await _ch.invokeMethod<String>('deviceName') ?? 'هاتف';
    final reg = await api.post('/admin/pay-devices', {'name': name});
    api.authorization = 'Device ${reg['key']}';
  }

  Merchant? _pending;

  /// A damaged saved merchant (an interrupted write, another version's shape) reads as none; the
  /// key is still tried with the API, which answers with the real merchant.
  Merchant? _savedMerchant(String saved) {
    try {
      return Merchant.fromJson(jsonDecode(saved) as Map);
    } catch (_) {
      return null;
    }
  }

  /// Signs in with the dashboard's mobile number and password, then registers this phone. Throws
  /// [ApiError] with the API's message. The app stays on the sign-in screen (to show the success
  /// sheet) until [enter] is called.
  Future<void> signIn(String phone, String password) async {
    // The API signs in by mobile (loginReq.phone); it normalizes +20 / Arabic digits itself.
    final previousAuth = await _storage.read(key: _authKey);
    final res = await api.post('/auth/login', {'phone': phone.trim(), 'password': password});
    api.authorization = 'Bearer ${res['token']}';
    try {
      _pending = await _me();
    } catch (_) {
      api.authorization = previousAuth;
      rethrow;
    }
    try {
      await _registerPhone();
    } on ApiError catch (e) {
      // An API without phone keys yet keeps the sign-in token; anything else stops the
      // sign-in, so the merchant retries instead of silently keeping a token that expires
      // in a day and stops confirming transfers.
      if (e.code != 'not_found') {
        // Nothing was saved yet: the phone keeps its previous session exactly as it was.
        _pending = null;
        api.authorization = previousAuth;
        rethrow;
      }
    } on MissingPluginException {
      // Not Android (tests, iPhone for now): keep the sign-in token.
    }
    // Only once the phone is registered does another store's setup leave this phone, so a
    // failed sign-in never drops the setup of the store still signed in.
    await _dropOtherStore();
    await _storage.write(key: _authKey, value: api.authorization);
    await _storage.write(key: _merchantKey, value: jsonEncode(_pending!.toJson()));
  }

  /// A phone that was signed in to another store keeps nothing of it: its setup, its waiting
  /// receipts and its queued messages must never reach the new store.
  Future<void> _dropOtherStore() async {
    final previousAuth = await _storage.read(key: _authKey);
    if (previousAuth == null) return;
    final saved = await _storage.read(key: _merchantKey);
    final previous = saved == null ? null : _savedMerchant(saved);
    if (previous != null && previous.tenantId.isNotEmpty && previous.tenantId == _pending!.tenantId) return;
    // The same mobile in a different store is still another store: the phone fallback only
    // counts when the saved merchant carries no store id (saved before it was kept).
    if (previous != null && previous.tenantId.isEmpty && previous.phone.isNotEmpty && previous.phone == _pending!.phone) return;
    setup.api = null;
    await _ch.invokeMethod<void>('stopService').catchError((_) {});
    await ReceiptLog.clear();
    await setup.clear();
  }

  /// Opens the app for the merchant who just signed in.
  void enter() {
    if (_pending == null) return;
    merchant = _pending;
    freshSignIn = true;
    _pending = null;
    setup.api = api;
    unawaited(setup.syncWithServer());
    _startService();
    notifyListeners();
  }

  /// Leaves at once; the server is told in the background (it was waiting up to 20 s for the
  /// answer before, owner 2026-11-26).
  Future<void> signOut() async {
    // The phone's own key stops on the server too; without internet it stops by itself once idle.
    api.delete('/admin/pay-devices/me').ignore();
    await _clear();
    notifyListeners();
  }

  Future<Merchant> _me() async {
    final me = await api.get('/auth/me');
    final user = (me['user'] as Map?) ?? me;
    return Merchant.fromJson(user);
  }

  void _startService() {
    setup.syncSendersToPhone().ignore();
    _ch.invokeMethod<void>('startService').catchError((_) {});
  }

  Future<void> _clear() async {
    setup.api = null;
    // Stop reading first, so no pass writes the log back after it is cleared.
    await _ch.invokeMethod<void>('stopService').catchError((_) {});
    await ReceiptLog.clear();
    await setup.clear();
    merchant = null;
    api.authorization = null;
    await _storage.delete(key: _authKey);
    await _storage.delete(key: _merchantKey);
  }
}
