import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../auth/session.dart';
import '../text/tatweel.dart';
import '../theme/koko_theme.dart';
import '../widgets/koko_sheet.dart';
import '../setup/permissions_screen.dart';
import '../setup/senders_screen.dart';
import '../setup/setup_store.dart';
import '../setup/sim_flow.dart';
import '../templates/mark_screen.dart';
import '../widgets/list_row.dart';

/// Settings: the signed-in account, the reading settings (next phases) and signing out. Every
/// choice and confirmation opens the bottom sheet.
class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key, required this.session});
  final Session session;

  Future<void> _signOut(BuildContext context) async {
    final yes = await showKokoSheet<bool>(
      context,
      const KokoSheet(
        tone: SheetTone.error,
        icon: LucideIcons.logOut,
        title: 'تسجيل الخروج؟',
        message: 'يتوقف هذا الهاتف عن تأكيد التحويلات حتى تسجل الدخول مرة أخرى.',
        action: 'تسجيل الخروج',
        secondary: 'إلغاء',
      ),
    );
    if (yes == true) await session.signOut();
  }

  @override
  Widget build(BuildContext context) {
    final m = session.merchant!;
    final setup = session.setup;
    return ListenableBuilder(listenable: Listenable.merge([setup, session.perms]), builder: (context, _) => ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 120), children: [
      const ScreenHeading(title: 'الإعدادات', description: 'الحساب وطريقة قراءة رسائل المحفظة'),
      _AccountCard(merchant: m),
      const SizedBox(height: 12),
      KokoCard(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
        child: Column(children: [
          ListRow(icon: LucideIcons.smartphone, title: 'شريحة المحفظة', subtitle: setup.simDone ? null : 'لم تُختر بعد', value: setup.simDone ? setup.sims.map(simLabel).join('  |  ') : null, onTap: () => manageWalletSims(context, session, setup)),
          ListRow(icon: LucideIcons.inbox, title: 'جهات الرسائل', subtitle: setup.sendersDone ? null : 'لم تُختر بعد', value: setup.sendersDone ? setup.senders.join('، ') : null, onTap: () => openSendersScreen(context, setup)),
          ListRow(icon: LucideIcons.textSelect, title: 'قوالب الرسائل', subtitle: setup.templatesDone ? 'قوالب محفوظة: ${setup.templates.length}' : 'لا توجد قوالب بعد', onTap: () => openMarkScreen(context, setup)),
          ListRow(icon: LucideIcons.shieldCheck, title: 'الصلاحيات', subtitle: session.perms.allGranted ? 'كل الصلاحيات مفعّلة' : 'صلاحيات ناقصة: ${session.perms.missing}', onTap: () => openPermissionsScreen(context, session.perms)),
        ]),
      ),
      const SizedBox(height: 12),
      KokoCard(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 4),
        child: ListRow(icon: LucideIcons.logOut, title: 'تسجيل الخروج', danger: true, onTap: () => _signOut(context)),
      ),
    ]));
  }
}

/// The signed-in account: picture and name with the role under it, then a divider and the email
/// on its own line (kept right-aligned although it reads left to right). Name and email are user
/// data, so they get no tatweel.
class _AccountCard extends StatelessWidget {
  const _AccountCard({required this.merchant});
  final Merchant merchant;

  @override
  Widget build(BuildContext context) {
    final m = merchant;
    return KokoCard(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Container(
            width: 56,
            height: 56,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: KokoColors.brand, borderRadius: BorderRadius.circular(KokoRadius.container)),
            child: Text(m.name.isEmpty ? 'k' : m.name.characters.first,
                style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w400)),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(m.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w400)),
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                decoration: BoxDecoration(color: KokoColors.brandLight, borderRadius: BorderRadius.circular(KokoRadius.badge)),
                child: KText(m.roleLabel, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w400, color: KokoColors.brandLightText)),
              ),
            ]),
          ),
        ]),
        const Padding(padding: EdgeInsets.symmetric(vertical: 14), child: Divider(height: 1, color: KokoColors.border)),
        Row(children: [
          const Icon(LucideIcons.mail, size: 17, color: KokoColors.muted),
          const SizedBox(width: 8),
          const KText('البريد الإلكتروني', style: TextStyle(fontSize: 13, color: KokoColors.text2)),
          const SizedBox(width: 12),
          Expanded(
            child: Align(
              alignment: AlignmentDirectional.centerEnd,
              child: Text(m.email,
                  textDirection: TextDirection.ltr,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w400, color: KokoColors.text)),
            ),
          ),
        ]),
      ]),
    );
  }
}
