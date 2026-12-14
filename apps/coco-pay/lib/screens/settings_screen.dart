import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../auth/session.dart';
import '../theme/coco_theme.dart';
import '../widgets/coco_sheet.dart';
import '../setup/permissions_screen.dart';
import '../setup/senders_screen.dart';
import '../setup/setup_store.dart';
import '../setup/sim_flow.dart';
import '../templates/templates_screen.dart';
import '../widgets/list_row.dart';

/// Settings: the signed-in account, the reading settings (next phases) and signing out. Every
/// choice and confirmation opens the bottom sheet.
class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key, required this.session});
  final Session session;

  Future<void> _signOut(BuildContext context) async {
    final yes = await showCocoSheet<bool>(
      context,
      const CocoSheet(
        tone: SheetTone.error,
        icon: LucideIcons.logOut,
        title: 'تسجيل الخروج؟',
        message: 'يتوقف هذا الهاتف عن تأكيد التحويلات حتى تسجل الدخول مرة أخرى، وتُحذف التحويلات التي لم تُرسل بعد من هذا الهاتف.',
        action: 'تسجيل الخروج',
        secondary: 'إلغاء',
      ),
    );
    if (yes == true) await session.signOut();
  }

  @override
  Widget build(BuildContext context) {
    final setup = session.setup;
    return ListenableBuilder(listenable: Listenable.merge([setup, session.perms]), builder: (context, _) => ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 120), children: [
      CocoCard(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
        child: Column(children: [
          ListRow(icon: LucideIcons.smartphone, title: 'شريحة الاستلام', subtitle: setup.simDone ? null : 'لم تُختر بعد', value: setup.simDone ? setup.sims.map(simLabel).join('  |  ') : null, onTap: () => manageWalletSims(context, session, setup)),
          ListRow(icon: LucideIcons.inbox, title: 'جهات الرسائل', subtitle: setup.sendersDone ? null : 'لم تُختر بعد', value: setup.sendersDone ? setup.senders.join('، ') : null, onTap: () => openSendersScreen(context, setup)),
          ListRow(icon: LucideIcons.textSelect, title: 'قوالب الرسائل', subtitle: setup.receiptTemplates > 0 ? 'قوالب محفوظة: ${setup.receiptTemplates}' : 'لا توجد قوالب بعد', onTap: () => openTemplatesScreen(context, setup)),
          ListRow(icon: LucideIcons.shieldCheck, title: 'الصلاحيات', subtitle: session.perms.allGranted ? 'كل الصلاحيات مفعّلة' : 'صلاحيات ناقصة: ${session.perms.missing}', onTap: () => openPermissionsScreen(context, session.perms)),
        ]),
      ),
      const SizedBox(height: 12),
      CocoCard(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 4),
        child: ListRow(icon: LucideIcons.logOut, title: 'تسجيل الخروج', danger: true, onTap: () => _signOut(context)),
      ),
    ]));
  }
}

