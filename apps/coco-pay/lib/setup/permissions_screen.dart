import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:permission_handler/permission_handler.dart' show openAppSettings;

import '../theme/coco_theme.dart';
import '../widgets/appear.dart';
import '../widgets/coco_route.dart';
import '../widgets/list_row.dart';
import 'permissions.dart';

/// The permissions page (owner, 2026-11-26): opens right after sign-in and from the home card's
/// button. Each permission shows its state with an icon (green check or amber alert), why it is
/// needed, and a button to grant it. States are checked again when the app returns to the front.
Future<void> openPermissionsScreen(BuildContext context, PermissionsState perms) =>
    Navigator.of(context).push(CocoRoute<void>(PermissionsScreen(perms: perms)));

class PermissionsScreen extends StatefulWidget {
  const PermissionsScreen({super.key, required this.perms});
  final PermissionsState perms;

  @override
  State<PermissionsScreen> createState() => _PermissionsScreenState();
}

class _PermissionsScreenState extends State<PermissionsScreen> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.perms.refresh();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) widget.perms.refresh();
  }

  @override
  Widget build(BuildContext context) {
    final perms = widget.perms;
    return Scaffold(
      body: Column(children: [
        Container(
          padding: EdgeInsets.fromLTRB(8, MediaQuery.viewPaddingOf(context).top + 8, 16, 10),
          decoration: const BoxDecoration(color: CocoColors.surface, border: Border(bottom: BorderSide(color: CocoColors.border))),
          child: Row(children: [
            IconButton(onPressed: () => Navigator.of(context).pop(), icon: const Icon(LucideIcons.arrowRight, color: CocoColors.text)),
            const Text('الصلاحيات', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w400)),
          ]),
        ),
        Expanded(
          child: ListenableBuilder(
            listenable: perms,
            builder: (context, _) => Appear(
              child: ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 120), children: [
                ScreenHeading(
                  title: perms.allGranted ? 'كل الصلاحيات مفعّلة' : 'صلاحيات مطلوبة',
                  description: perms.allGranted
                      ? 'يستطيع التطبيق قراءة رسائل الاستلام وتأكيد التحويلات.'
                      : 'امنح الصلاحيات الناقصة ليعمل التأكيد التلقائي. لا يقرأ التطبيق إلا ما يخص التحويلات.',
                ),
                for (final p in permList) _PermCard(info: p, granted: perms.granted[p.id] ?? false, onGrant: () => perms.request(p.id)),
                const SizedBox(height: 6),
                // Android closes notification access for an app installed from a file until it is
                // allowed on the app's own page; Xiaomi, Oppo, Huawei... keep auto-start there too.
                const Text(
                  'إذا رفض الهاتف صلاحية أو أوقف التطبيق بعد إغلاقه، افتح صفحة التطبيق في إعدادات الهاتف: من القائمة أعلى الصفحة اختر «السماح بالإعدادات المحظورة»، وفعّل «التشغيل التلقائي» إن وُجد.',
                  style: TextStyle(fontSize: 13, color: CocoColors.text2, height: 1.6),
                ),
                const SizedBox(height: 4),
                const Align(alignment: AlignmentDirectional.centerStart, child: TextButton(onPressed: openAppSettings, child: Text('فتح صفحة التطبيق'))),
              ]),
            ),
          ),
        ),
      ]),
      bottomNavigationBar: SafeArea(
        minimum: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        child: FilledButton(onPressed: () => Navigator.of(context).pop(), child: const Text('متابعة')),
      ),
    );
  }
}

class _PermCard extends StatelessWidget {
  const _PermCard({required this.info, required this.granted, required this.onGrant});
  final PermInfo info;
  final bool granted;
  final VoidCallback onGrant;

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: CocoColors.surface,
          borderRadius: BorderRadius.circular(CocoRadius.surface),
          border: Border.all(color: CocoColors.border),
        ),
        child: Row(children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(color: CocoColors.surface2, borderRadius: BorderRadius.circular(CocoRadius.icon)),
            child: Icon(info.icon, size: 21, color: CocoColors.text),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Flexible(child: Text(info.title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w400))),
                const SizedBox(width: 6),
                Icon(granted ? LucideIcons.circleCheck : LucideIcons.circleAlert, size: 18, color: granted ? CocoColors.brand : const Color(0xFFD97706)),
              ]),
              const SizedBox(height: 2),
              Text(info.why, style: const TextStyle(fontSize: 13, color: CocoColors.text2, height: 1.5)),
            ]),
          ),
          const SizedBox(width: 8),
          if (granted)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(color: CocoColors.brandLight, borderRadius: BorderRadius.circular(CocoRadius.badge)),
              child: Text('مفعّلة', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w400, color: CocoColors.brandLightText)),
            )
          else
            FilledButton(
              style: FilledButton.styleFrom(minimumSize: const Size(72, 38), padding: const EdgeInsets.symmetric(horizontal: 14)),
              onPressed: onGrant,
              child: const Text('منح'),
            ),
        ]),
      );
}
