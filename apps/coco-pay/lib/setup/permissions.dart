import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:flutter/widgets.dart' show IconData;
import 'package:permission_handler/permission_handler.dart';

import 'device.dart' show chosenAppLabels;

/// The permissions automatic confirmation needs, with their state. Checked again whenever the app
/// comes back to the front (the merchant may have changed them in the phone's settings).

enum PermId { phone, sms, notifications, notificationAccess, battery }

class PermInfo {
  const PermInfo(this.id, this.icon, this.title, this.why);
  final PermId id;
  final IconData icon;
  final String title;
  final String why;
}

const permList = [
  PermInfo(PermId.phone, LucideIcons.smartphone, 'الهاتف', 'لمعرفة شرائح الهاتف ورقم المحفظة.'),
  PermInfo(PermId.sms, LucideIcons.messageSquare, 'الرسائل', 'لقراءة رسائل الاستلام من الجهات التي تختارها فقط.'),
  PermInfo(PermId.notificationAccess, LucideIcons.bellRing, 'قراءة إشعارات التطبيقات', 'لقراءة إشعارات انستا باي وتطبيقات البنوك. غير مطلوبة لمن يستقبل برسائل SMS فقط.'),
  PermInfo(PermId.notifications, LucideIcons.bell, 'الإشعارات', 'لإبلاغك عند تأكيد تحويل أو وصول رسالة تحتاج تحديدًا.'),
  PermInfo(PermId.battery, LucideIcons.batteryCharging, 'العمل في الخلفية', 'حتى لا يوقف الهاتف التطبيق لتوفير البطارية.'),
];

class PermissionsState extends ChangeNotifier {
  static const _ch = MethodChannel('coco/device');
  final Map<PermId, bool> granted = {for (final p in permList) p.id: false};

  /// Notification access serves the chosen apps only: a store reading SMS alone does without it.
  bool _appsChosen = false;
  bool needed(PermId id) => id != PermId.notificationAccess || _appsChosen;

  int get missing => granted.entries.where((e) => !e.value && needed(e.key)).length;
  bool get allGranted => missing == 0;

  Future<void> refresh() async {
    try {
      granted[PermId.phone] = await Permission.phone.isGranted;
      granted[PermId.sms] = await Permission.sms.isGranted;
      granted[PermId.notifications] = await Permission.notification.isGranted;
      granted[PermId.battery] = await Permission.ignoreBatteryOptimizations.isGranted;
      granted[PermId.notificationAccess] = await _ch.invokeMethod<bool>('notificationAccess') ?? false;
      _appsChosen = (await chosenAppLabels()).isNotEmpty;
    } on MissingPluginException {
      // Not Android: reading receipts is not available, every permission stays ungranted.
      for (final p in permList) {
        granted[p.id] = false;
      }
    }
    notifyListeners();
  }

  /// Asks for one permission; one refused for good, and notification access, open the settings.
  Future<void> request(PermId id) async {
    if (id == PermId.notificationAccess) {
      try {
        await _ch.invokeMethod<void>('openNotificationAccess');
      } on MissingPluginException {
        // Not Android: there is no such setting to open.
      }
      return; // checked again when the app comes back
    }
    final p = switch (id) {
      PermId.phone => Permission.phone,
      PermId.sms => Permission.sms,
      PermId.notifications => Permission.notification,
      PermId.battery => Permission.ignoreBatteryOptimizations,
      PermId.notificationAccess => Permission.notification,
    };
    final status = await p.request();
    if (status.isPermanentlyDenied) await openAppSettings();
    await refresh();
  }
}
