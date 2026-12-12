import 'dart:async';

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../auth/session.dart';
import '../theme/coco_theme.dart';
import '../widgets/coco_sheet.dart';
import '../setup/permissions.dart';
import '../setup/permissions_screen.dart';
import '../setup/senders_screen.dart';
import '../setup/setup_store.dart';
import '../setup/sim_flow.dart';
import '../templates/mark_screen.dart';
import '../templates/templates_screen.dart';
import '../reader/receipts.dart';
import '../widgets/account_card.dart';
import '../widgets/list_row.dart';

/// The home screen: whether automatic confirmation runs on this phone and the steps left to turn it
/// on. The steps (wallet SIM, senders, templates) arrive in the next phases
/// (plans/handoffs/PLAN_coco_pay_app_2026-11-26.md); until then they say so.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, required this.session});
  final Session session;

  @override
  Widget build(BuildContext context) {
    final m = session.merchant!;
    final setup = session.setup;
    return ListenableBuilder(listenable: Listenable.merge([setup, session.perms]), builder: (context, _) => ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 120), children: [
      AccountCard(merchant: m),
      const SizedBox(height: 12),
      _StatusCard(session: session),
      const SizedBox(height: 12),
      _StepsCard(
        done: setup.simDone && setup.sendersDone && setup.templatesDone,
        children: [
          const ListRow(icon: LucideIcons.circleCheck, title: 'تسجيل الدخول', subtitle: 'الهاتف مرتبط بحساب المتجر', tag: 'تم'),
          ListRow(icon: LucideIcons.smartphone, title: 'اختيار شريحة الاستلام', subtitle: setup.simDone ? null : 'الرقم المضاف في إعدادات الدفع', value: setup.simDone ? setup.sims.map(simLabel).join('  |  ') : null, tag: setup.simDone ? 'تم' : null, onTap: () => manageWalletSims(context, session, setup)),
          ListRow(icon: LucideIcons.inbox, title: 'اختيار جهة الرسائل', subtitle: setup.sendersDone ? null : 'مثل فودافون كاش أو انستا باي', value: setup.sendersDone ? setup.senders.join('، ') : null, tag: setup.sendersDone ? 'تم' : null, onTap: () => openSendersScreen(context, setup)),
          ListRow(icon: LucideIcons.bellRing, title: 'تطبيقات الإشعارات', subtitle: 'مثل انستا باي وتطبيقات البنوك', tag: session.perms.granted[PermId.notificationAccess] == true ? 'مفعّلة' : null, onTap: () => openNotificationAppsScreen(context, setup, session.perms)),
          ListRow(icon: LucideIcons.textSelect, title: 'تحديد المبلغ ورقم العملية', subtitle: setup.templatesDone ? null : (setup.sendersWithoutTemplate.isEmpty ? 'من رسالة استلام حقيقية' : 'ينقص قالب لجهة: ${setup.sendersWithoutTemplate.join('، ')}'), value: setup.templatesDone ? 'قوالب محفوظة: ${setup.receiptTemplates}' : null, tag: setup.templatesDone ? 'تم' : null, onTap: () => setup.templatesDone ? openTemplatesScreen(context, setup) : openMarkScreen(context, setup)),
        ],
      ),
      const SizedBox(height: 12),
      const _ReportCard(),
    ]));
  }
}

/// A step that arrives in the next update of the app.
void showSoonSheet(BuildContext context, String title) => showCocoSheet(
      context,
      CocoSheet(tone: SheetTone.info, icon: LucideIcons.hourglass, title: title, message: 'هذه الخطوة تُضاف في التحديث القادم من التطبيق.', action: 'حسنًا'),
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
    return CocoCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(color: ready ? CocoColors.brandLight : const Color(0xFFFFF4E5), borderRadius: BorderRadius.circular(CocoRadius.container)),
            child: Icon(ready ? LucideIcons.shieldCheck : LucideIcons.shieldAlert, color: ready ? CocoColors.brand : amber, size: 26),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ready ? 'التأكيد التلقائي جاهز' : 'التأكيد التلقائي غير مفعّل', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w400)),
              const SizedBox(height: 2),
              Text(ready ? 'تُقرأ رسائل الاستلام وتُطابق مع الطلبات.' : 'أكمل الخطوات ليبدأ الهاتف في قراءة رسائل المحفظة.',
                  style: const TextStyle(fontSize: 13, color: CocoColors.text2, height: 1.5)),
            ]),
          ),
        ]),
        const SizedBox(height: 14),
        Row(children: [
          Expanded(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(CocoRadius.badge),
              child: LinearProgressIndicator(value: done / steps.length, minHeight: 8, backgroundColor: CocoColors.surface2, color: CocoColors.brand),
            ),
          ),
          const SizedBox(width: 10),
          Text('$done / ${steps.length}', textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w400, color: CocoColors.text2)),
        ]),
        if (!perms.allGranted) ...[
          const SizedBox(height: 14),
          OutlinedButton.icon(
            onPressed: () => openPermissionsScreen(context, perms),
            icon: const Icon(LucideIcons.shieldAlert, size: 18, color: amber),
            label: Text('عرض الصلاحيات الناقصة (${perms.missing})'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
              foregroundColor: CocoColors.text,
              side: const BorderSide(color: Color(0xFFF5C27A)),
              backgroundColor: const Color(0xFFFFF8EE),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(CocoRadius.control)),
              textStyle: const TextStyle(fontFamily: cocoFont, fontFamilyFallback: cocoFontFallback, fontSize: 15, fontWeight: FontWeight.w400),
            ),
          ),
        ],
      ]),
    );
  }
}

/// The setup steps, opened and closed by a tap on the head (owner, 2026-12-04); open until every
/// step is done.
class _StepsCard extends StatefulWidget {
  const _StepsCard({required this.done, required this.children});
  final bool done;
  final List<Widget> children;

  @override
  State<_StepsCard> createState() => _StepsCardState();
}

class _StepsCardState extends State<_StepsCard> {
  late bool _open = !widget.done;

  @override
  Widget build(BuildContext context) => CocoCard(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 4),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          InkWell(
            onTap: () => setState(() => _open = !_open),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Row(children: [
                const Expanded(child: Text('خطوات التفعيل', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w400))),
                if (widget.done) const Padding(padding: EdgeInsetsDirectional.only(end: 8), child: Icon(LucideIcons.circleCheck, size: 18, color: CocoColors.brand)),
                AnimatedRotation(turns: _open ? 0.5 : 0, duration: CocoMotion.base, child: const Icon(LucideIcons.chevronDown, size: 20, color: CocoColors.text2)),
              ]),
            ),
          ),
          AnimatedSize(
            duration: CocoMotion.base,
            curve: CocoMotion.curve,
            alignment: Alignment.topCenter,
            child: _open ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [...widget.children, const SizedBox(height: 4)]) : const SizedBox(width: double.infinity),
          ),
        ]),
      );
}

/// A short report of what this phone read today (owner, 2026-12-04): the amounts and transfers that
/// confirmed an order, and those not confirmed yet. Read from the phone's own log.
class _ReportCard extends StatefulWidget {
  const _ReportCard();

  @override
  State<_ReportCard> createState() => _ReportCardState();
}

class _ReportCardState extends State<_ReportCard> {
  ReceiptLog? _log;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _load();
    // Read again like the transfers page, so a match made while the page is open shows.
    _timer = Timer.periodic(const Duration(seconds: 15), (_) => _load());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _load() => ReceiptLog.load().then((l) {
        if (mounted) setState(() => _log = l);
      });

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final today = (_log?.receipts ?? const <Receipt>[]).where((r) => r.receivedAt.year == now.year && r.receivedAt.month == now.month && r.receivedAt.day == now.day).toList();
    final confirmed = today.where((r) => r.state == ReceiptState.matched).toList();
    final open = today.where((r) => r.state == ReceiptState.sent || r.state == ReceiptState.waiting).toList();
    int sum(List<Receipt> l) => l.fold(0, (s, r) => s + r.amountPiasters);
    return CocoCard(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const Text('تقرير اليوم', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w400)),
        const SizedBox(height: 12),
        _ReportLine(icon: LucideIcons.circleCheck, color: CocoColors.brand, label: 'تحويلات أكدت طلبات', count: confirmed.length, amount: sum(confirmed)),
        const SizedBox(height: 10),
        _ReportLine(icon: LucideIcons.clock, color: const Color(0xFFB45309), label: 'تحويلات لم تؤكد طلبًا بعد', count: open.length, amount: sum(open)),
        const SizedBox(height: 10),
        _ReportLine(icon: LucideIcons.receipt, color: CocoColors.text2, label: 'كل التحويلات المقروءة', count: today.length, amount: sum(today)),
      ]),
    );
  }
}

class _ReportLine extends StatelessWidget {
  const _ReportLine({required this.icon, required this.color, required this.label, required this.count, required this.amount});
  final IconData icon;
  final Color color;
  final String label;
  final int count;
  final int amount;

  @override
  Widget build(BuildContext context) => Row(children: [
        Icon(icon, size: 18, color: color),
        const SizedBox(width: 8),
        Expanded(child: Text('$label ($count)', style: const TextStyle(fontSize: 14, color: CocoColors.text))),
        Text('${formatAmount(amount)} ج.م', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w400)),
      ]);
}
