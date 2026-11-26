import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:permission_handler/permission_handler.dart';

import '../text/tatweel.dart';
import '../theme/koko_theme.dart';
import '../widgets/appear.dart';
import '../widgets/dots_spinner.dart';
import '../widgets/koko_route.dart';
import '../widgets/koko_sheet.dart';
import '../widgets/list_row.dart';
import 'device.dart';
import 'setup_store.dart';

/// Choosing who sends the wallet receipts (owner, 2026-11-26): the senders in the phone's SMS inbox,
/// likely wallets and banks first, each with its last message so the merchant recognises it. Only
/// the chosen senders are read later; other messages are never read or sent.
Future<void> openSendersScreen(BuildContext context, SetupStore setup) async {
  final status = await Permission.sms.request();
  if (!context.mounted) return;
  if (!status.isGranted) {
    final open = await showKokoSheet<bool>(
      context,
      const KokoSheet(
        tone: SheetTone.error,
        icon: LucideIcons.shieldAlert,
        title: 'إذن الرسائل مطلوب',
        message: 'يحتاج التطبيق هذا الإذن ليعرض جهات الرسائل، ثم يقرأ رسائل الجهات التي تختارها فقط.',
        action: 'فتح الإعدادات',
        secondary: 'إلغاء',
      ),
    );
    if (open == true) await openAppSettings();
    return;
  }
  await Navigator.of(context).push(KokoRoute<void>(SendersScreen(setup: setup)));
}

class SendersScreen extends StatefulWidget {
  const SendersScreen({super.key, required this.setup});
  final SetupStore setup;

  @override
  State<SendersScreen> createState() => _SendersScreenState();
}

class _SendersScreenState extends State<SendersScreen> {
  late final Set<String> _chosen = {...widget.setup.senders};
  List<SmsSender>? _senders;
  List<NotificationApp> _apps = const [];

  @override
  void initState() {
    super.initState();
    Device.smsSenders().then((s) {
      if (mounted) setState(() => _senders = s);
    });
    // Apps that posted notifications (names only); a chosen one is kept by its name, like a sender.
    notificationApps().then((a) {
      if (mounted) setState(() => _apps = a);
    });
  }

  Future<void> _save() async {
    final nav = Navigator.of(context);
    await widget.setup.chooseSenders(_chosen.toList());
    await chooseNotificationApps([for (final a in _apps) if (_chosen.contains(a.label)) a.package]);
    if (!mounted) return;
    showKokoSheet<void>(context, const KokoSheet(tone: SheetTone.success, title: 'تم حفظ جهات الرسائل', message: 'تُقرأ رسائل هذه الجهات فقط.'));
    await Future<void>.delayed(const Duration(milliseconds: 1100));
    if (nav.canPop()) nav.pop();
    if (nav.canPop()) nav.pop();
  }

  @override
  Widget build(BuildContext context) {
    final senders = _senders;
    return Scaffold(
      body: Column(children: [
        Container(
          padding: EdgeInsets.fromLTRB(8, MediaQuery.viewPaddingOf(context).top + 8, 16, 10),
          decoration: const BoxDecoration(color: KokoColors.surface, border: Border(bottom: BorderSide(color: KokoColors.border))),
          child: Row(children: [
            IconButton(onPressed: () => Navigator.of(context).pop(), icon: const Icon(LucideIcons.arrowRight, color: KokoColors.text)),
            const KText('اختيار جهة الرسائل', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
          ]),
        ),
        Expanded(
          child: senders == null
              ? const Center(child: DotsSpinner(size: 34, color: KokoColors.brand))
              : Appear(
                  child: ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 120), children: [
                    const ScreenHeading(title: 'من يرسل رسائل الاستلام؟', description: 'اختر جهة المحفظة أو البنك (مثل فودافون كاش أو انستا باي). يمكن اختيار أكثر من جهة.'),
                    if (senders.isEmpty)
                      const EmptyCard(icon: LucideIcons.inbox, title: 'لا توجد رسائل', message: 'لم يُعثر على رسائل في صندوق الوارد بهذا الهاتف.')
                    else
                      for (final s in senders) _SenderTile(sender: s, chosen: _chosen.contains(s.address), onTap: () => setState(() => _chosen.contains(s.address) ? _chosen.remove(s.address) : _chosen.add(s.address))),
                    const SizedBox(height: 10),
                    const ScreenHeading(title: 'تطبيقات الإشعارات', description: 'لإشعارات انستا باي وتطبيقات البنوك. يظهر التطبيق هنا بعد أن يصل منه إشعار، مع صلاحية قراءة إشعارات التطبيقات.'),
                    if (_apps.isEmpty)
                      const EmptyCard(icon: LucideIcons.bellRing, title: 'لا توجد تطبيقات بعد', message: 'امنح صلاحية قراءة إشعارات التطبيقات، ثم انتظر إشعارًا من التطبيق وعُد هنا.')
                    else
                      for (final a in _apps) _AppTile(app: a, chosen: _chosen.contains(a.label), onTap: () => setState(() => _chosen.contains(a.label) ? _chosen.remove(a.label) : _chosen.add(a.label))),
                  ]),
                ),
        ),
      ]),
      bottomNavigationBar: SafeArea(
        minimum: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        child: FilledButton(
          onPressed: _chosen.isEmpty ? null : _save,
          child: KText(_chosen.isEmpty ? 'اختر جهة واحدة على الأقل' : 'حفظ (${_chosen.length})'),
        ),
      ),
    );
  }
}

/// One sender: its name (user data), a "wallet" tag when it looks like one, its last message and
/// how many messages it sent.
class _SenderTile extends StatelessWidget {
  const _SenderTile({required this.sender, required this.chosen, required this.onTap});
  final SmsSender sender;
  final bool chosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Material(
          color: chosen ? KokoColors.brandLight : KokoColors.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(KokoRadius.surface - 6),
            side: BorderSide(color: chosen ? KokoColors.brand : KokoColors.border, width: chosen ? 1.5 : 1),
          ),
          child: InkWell(
            onTap: onTap,
            customBorder: RoundedRectangleBorder(borderRadius: BorderRadius.circular(KokoRadius.surface - 6)),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Icon(chosen ? LucideIcons.squareCheck : LucideIcons.square, size: 22, color: chosen ? KokoColors.brand : KokoColors.muted),
                  const SizedBox(width: 10),
                  Expanded(child: Text(sender.address, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700))),
                  if (sender.likelyWallet)
                    Container(
                      margin: const EdgeInsetsDirectional.only(start: 8),
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(color: KokoColors.brand, borderRadius: BorderRadius.circular(KokoRadius.badge)),
                      child: const KText('محفظة غالبًا', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Colors.white)),
                    ),
                ]),
                const SizedBox(height: 8),
                Text(sender.lastBody, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: KokoColors.text2, height: 1.5)),
                const SizedBox(height: 6),
                Text('${tatweel('عدد الرسائل')}: ${sender.count}', style: const TextStyle(fontSize: 12, color: KokoColors.muted)),
              ]),
            ),
          ),
        ),
      );
}

/// One app that posted notifications: its name (no message text is kept for apps not chosen).
class _AppTile extends StatelessWidget {
  const _AppTile({required this.app, required this.chosen, required this.onTap});
  final NotificationApp app;
  final bool chosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Material(
          color: chosen ? KokoColors.brandLight : KokoColors.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(KokoRadius.surface - 6),
            side: BorderSide(color: chosen ? KokoColors.brand : KokoColors.border, width: chosen ? 1.5 : 1),
          ),
          child: InkWell(
            onTap: onTap,
            customBorder: RoundedRectangleBorder(borderRadius: BorderRadius.circular(KokoRadius.surface - 6)),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Row(children: [
                Icon(chosen ? LucideIcons.squareCheck : LucideIcons.square, size: 22, color: chosen ? KokoColors.brand : KokoColors.muted),
                const SizedBox(width: 10),
                const Icon(LucideIcons.appWindow, size: 20, color: KokoColors.text2),
                const SizedBox(width: 8),
                Expanded(child: Text(app.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700))),
              ]),
            ),
          ),
        ),
      );
}
