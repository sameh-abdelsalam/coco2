import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../auth/session.dart';
import '../theme/koko_theme.dart';
import '../widgets/koko_sheet.dart';
import '../setup/permissions.dart';
import '../setup/permissions_screen.dart';
import '../setup/senders_screen.dart';
import '../setup/setup_store.dart';
import '../setup/sim_flow.dart';
import '../templates/mark_screen.dart';
import '../templates/templates_screen.dart';
import '../widgets/list_row.dart';

/// The home screen: whether automatic confirmation runs on this phone and the steps left to turn it
/// on. The steps (wallet SIM, senders, templates) arrive in the next phases
/// (plans/handoffs/PLAN_koko_pay_app_2026-11-26.md); until then they say so.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, required this.session});
  final Session session;

  @override
  Widget build(BuildContext context) {
    final m = session.merchant!;
    final setup = session.setup;
    return ListenableBuilder(listenable: Listenable.merge([setup, session.perms]), builder: (context, _) => ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 120), children: [
      ScreenHeading(title: 'مرحبًا', name: m.name, description: 'حالة تأكيد التحويلات على هذا الهاتف'),
      _StatusCard(session: session),
      const SizedBox(height: 12),
      KokoCard(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('خطوات التفعيل', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w400)),
          const SizedBox(height: 4),
          const ListRow(icon: LucideIcons.circleCheck, title: 'تسجيل الدخول', subtitle: 'الهاتف مرتبط بحساب المتجر', tag: 'تم'),
          ListRow(icon: LucideIcons.smartphone, title: 'اختيار شريحة الاستلام', subtitle: setup.simDone ? null : 'الرقم المضاف في إعدادات الدفع', value: setup.simDone ? setup.sims.map(simLabel).join('  |  ') : null, tag: setup.simDone ? 'تم' : null, onTap: () => manageWalletSims(context, session, setup)),
          ListRow(icon: LucideIcons.inbox, title: 'اختيار جهة الرسائل', subtitle: setup.sendersDone ? null : 'مثل فودافون كاش أو انستا باي', value: setup.sendersDone ? setup.senders.join('، ') : null, tag: setup.sendersDone ? 'تم' : null, onTap: () => openSendersScreen(context, setup)),
          ListRow(icon: LucideIcons.bellRing, title: 'تطبيقات الإشعارات', subtitle: 'مثل انستا باي وتطبيقات البنوك', tag: session.perms.granted[PermId.notificationAccess] == true ? 'مفعّلة' : null, onTap: () => openNotificationAppsScreen(context, setup, session.perms)),
          ListRow(icon: LucideIcons.textSelect, title: 'تحديد المبلغ ورقم العملية', subtitle: setup.templatesDone ? null : 'من رسالة استلام حقيقية', value: setup.templatesDone ? 'قوالب محفوظة: ${setup.receiptTemplates}' : null, tag: setup.templatesDone ? 'تم' : null, onTap: () => setup.templatesDone ? openTemplatesScreen(context, setup) : openMarkScreen(context, setup)),
        ]),
      ),
      const SizedBox(height: 12),
      const EmptyCard(icon: LucideIcons.receipt, title: 'لا توجد تحويلات بعد', message: 'تظهر هنا التحويلات المقروءة ونتيجة مطابقتها مع الطلبات.'),
    ]));
  }
}

/// A step that arrives in the next update of the app.
void showSoonSheet(BuildContext context, String title) => showKokoSheet(
      context,
      KokoSheet(tone: SheetTone.info, icon: LucideIcons.hourglass, title: title, message: 'هذه الخطوة تُضاف في التحديث القادم من التطبيق.', action: 'حسنًا'),
    );

/// Whether automatic confirmation runs, organized (owner, 2026-11-26): a state icon, the title and
/// one line, a bar of the steps done, and while permissions are missing a button that opens the
/// permissions page with their count.
class _StatusCard extends StatelessWidget {
  const _StatusCard({required this.session});
  final Session session;

  @override
  Widget build(BuildContext context) {
    final perms = session.perms;
    final setup = session.setup;
    final steps = [true, perms.allGranted, setup.simDone, setup.sendersDone, setup.templatesDone];
    final done = steps.where((s) => s).length;
    final ready = done == steps.length;
    const amber = Color(0xFFB45309);
    return KokoCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(color: ready ? KokoColors.brandLight : const Color(0xFFFFF4E5), borderRadius: BorderRadius.circular(KokoRadius.container)),
            child: Icon(ready ? LucideIcons.shieldCheck : LucideIcons.shieldAlert, color: ready ? KokoColors.brand : amber, size: 26),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ready ? 'التأكيد التلقائي جاهز' : 'التأكيد التلقائي غير مفعّل', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w400)),
              const SizedBox(height: 2),
              Text(ready ? 'تُقرأ رسائل الاستلام وتُطابق مع الطلبات.' : 'أكمل الخطوات ليبدأ الهاتف في قراءة رسائل المحفظة.',
                  style: const TextStyle(fontSize: 13, color: KokoColors.text2, height: 1.5)),
            ]),
          ),
        ]),
        const SizedBox(height: 14),
        Row(children: [
          Expanded(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(KokoRadius.badge),
              child: LinearProgressIndicator(value: done / steps.length, minHeight: 8, backgroundColor: KokoColors.surface2, color: KokoColors.brand),
            ),
          ),
          const SizedBox(width: 10),
          Text('$done / ${steps.length}', textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w400, color: KokoColors.text2)),
        ]),
        if (!perms.allGranted) ...[
          const SizedBox(height: 14),
          OutlinedButton.icon(
            onPressed: () => openPermissionsScreen(context, perms),
            icon: const Icon(LucideIcons.shieldAlert, size: 18, color: amber),
            label: Text('عرض الصلاحيات الناقصة (${perms.missing})'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
              foregroundColor: KokoColors.text,
              side: const BorderSide(color: Color(0xFFF5C27A)),
              backgroundColor: const Color(0xFFFFF8EE),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(KokoRadius.control)),
              textStyle: const TextStyle(fontFamily: kokoFont, fontFamilyFallback: kokoFontFallback, fontSize: 15, fontWeight: FontWeight.w400),
            ),
          ),
        ],
      ]),
    );
  }
}
