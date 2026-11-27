import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../text/tatweel.dart';
import '../theme/koko_theme.dart';
import '../widgets/appear.dart';
import '../widgets/koko_route.dart';
import '../widgets/list_row.dart';
import 'permissions.dart';

/// The permissions page (owner, 2026-11-26): opens right after sign-in and from the home card's
/// button. Each permission shows its state with an icon (green check or amber alert), why it is
/// needed, and a button to grant it. States are checked again when the app returns to the front.
Future<void> openPermissionsScreen(BuildContext context, PermissionsState perms) =>
    Navigator.of(context).push(KokoRoute<void>(PermissionsScreen(perms: perms)));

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
          decoration: const BoxDecoration(color: KokoColors.surface, border: Border(bottom: BorderSide(color: KokoColors.border))),
          child: Row(children: [
            IconButton(onPressed: () => Navigator.of(context).pop(), icon: const Icon(LucideIcons.arrowRight, color: KokoColors.text)),
            const KText('الصلاحيات', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w400)),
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
              ]),
            ),
          ),
        ),
      ]),
      bottomNavigationBar: SafeArea(
        minimum: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        child: FilledButton(onPressed: () => Navigator.of(context).pop(), child: const KText('متابعة')),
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
          color: KokoColors.surface,
          borderRadius: BorderRadius.circular(KokoRadius.surface - 6),
          border: Border.all(color: KokoColors.border),
        ),
        child: Row(children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(color: KokoColors.surface2, borderRadius: BorderRadius.circular(KokoRadius.icon)),
            child: Icon(info.icon, size: 21, color: KokoColors.text),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Flexible(child: KText(info.title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w400))),
                const SizedBox(width: 6),
                Icon(granted ? LucideIcons.circleCheck : LucideIcons.circleAlert, size: 18, color: granted ? KokoColors.brand : const Color(0xFFD97706)),
              ]),
              const SizedBox(height: 2),
              KText(info.why, style: const TextStyle(fontSize: 13, color: KokoColors.text2, height: 1.5)),
            ]),
          ),
          const SizedBox(width: 8),
          if (granted)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(color: KokoColors.brandLight, borderRadius: BorderRadius.circular(KokoRadius.badge)),
              child: KText('مفعّلة', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w400, color: KokoColors.brandLightText)),
            )
          else
            FilledButton(
              style: FilledButton.styleFrom(minimumSize: const Size(72, 38), padding: const EdgeInsets.symmetric(horizontal: 14)),
              onPressed: onGrant,
              child: const KText('منح'),
            ),
        ]),
      );
}
