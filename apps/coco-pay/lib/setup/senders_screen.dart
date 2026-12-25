import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:permission_handler/permission_handler.dart';

import '../theme/coco_theme.dart';
import '../widgets/appear.dart';
import '../widgets/dots_spinner.dart';
import '../widgets/coco_route.dart';
import '../widgets/coco_sheet.dart';
import '../widgets/list_row.dart';
import 'device.dart';
import 'permissions.dart';
import 'setup_store.dart';

/// Choosing who sends the wallet receipts (owner, 2026-11-26): the senders in the phone's SMS inbox,
/// likely wallets and banks first, each with its last message so the merchant recognises it. Only
/// the chosen senders are read later; other messages are never read or sent.
Future<void> openSendersScreen(BuildContext context, SetupStore setup) async {
  final status = await Permission.sms.request();
  if (!context.mounted) return;
  if (!status.isGranted) {
    final open = await showCocoSheet<bool>(
      context,
      const CocoSheet(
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
  await Navigator.of(context).push(CocoRoute<void>(SendersScreen(setup: setup)));
}

/// Its own setup step (owner, 2026-12-04): the apps whose notifications carry transfers (InstaPay,
/// banks). Without notification access it opens that setting first; an app is listed once a
/// notification of it arrived after the access was given.
Future<void> openNotificationAppsScreen(BuildContext context, SetupStore setup, PermissionsState perms) async {
  await perms.refresh();
  if (!context.mounted) return;
  if (perms.granted[PermId.notificationAccess] != true) {
    final open = await showCocoSheet<bool>(
      context,
      const CocoSheet(
        tone: SheetTone.info,
        icon: LucideIcons.bellRing,
        title: 'صلاحية قراءة الإشعارات مطلوبة',
        message: 'فعّل CoCo Pay في صفحة قراءة الإشعارات، ثم انتظر وصول إشعار تحويل من التطبيق وعُد إلى هذه الخطوة.',
        action: 'فتح الإعدادات',
        secondary: 'إلغاء',
      ),
    );
    if (open == true) await perms.request(PermId.notificationAccess);
    return;
  }
  await Navigator.of(context).push(CocoRoute<void>(SendersScreen(setup: setup, apps: true)));
  await perms.refresh(); // the access is needed once an app is chosen
}

class SendersScreen extends StatefulWidget {
  const SendersScreen({super.key, required this.setup, this.apps = false});
  final SetupStore setup;

  /// true: the notification apps step; false: the SMS senders step.
  final bool apps;

  @override
  State<SendersScreen> createState() => _SendersScreenState();
}

class _SendersScreenState extends State<SendersScreen> {
  late final Set<String> _chosen = {...widget.setup.senders};
  List<SmsSender>? _senders;
  List<NotificationApp> _apps = const [];
  bool _appsLoaded = false;
  bool _loadFailed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  void _load() {
    if (_loadFailed) setState(() => _loadFailed = false);
    if (!widget.apps) {
      Device.smsSenders().then((s) {
        if (mounted) setState(() => _senders = s);
      }).catchError((_) {
        // A failed phone read says so with a retry, never an endless spinner.
        if (mounted) setState(() { _senders = const []; _loadFailed = true; });
      });
    }
    // The phone's apps with their icons; a chosen one is kept by its name, like a sender. The apps
    // step shows its spinner until they are read.
    notificationApps().then((a) {
      if (mounted) {
        setState(() {
          _apps = a;
          _appsLoaded = true;
          if (widget.apps) _senders = const [];
        });
      }
    }).catchError((_) {
      if (mounted) setState(() { _appsLoaded = true; _loadFailed = true; if (widget.apps) _senders = const []; });
    });
  }

  Future<void> _save() async {
    final nav = Navigator.of(context);
    await widget.setup.chooseSenders(_chosen.toList());
    // Only the apps step rewrites the chosen notification apps: saving SMS senders before
    // the apps list loaded used to wipe them, and InstaPay notifications stopped being read.
    if (widget.apps) await chooseNotificationApps([for (final a in _apps) if (_chosen.contains(a.label)) a.package]);
    if (!mounted) return;
    showCocoSheet<void>(context, const CocoSheet(tone: SheetTone.success, title: 'تم حفظ جهات الرسائل', message: 'تُقرأ رسائل هذه الجهات فقط.'), dismissible: false);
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
          decoration: const BoxDecoration(color: CocoColors.surface, border: Border(bottom: BorderSide(color: CocoColors.border))),
          child: Row(children: [
            IconButton(onPressed: () => Navigator.of(context).pop(), icon: const Icon(LucideIcons.arrowRight, color: CocoColors.text)),
            Text(widget.apps ? 'تطبيقات الإشعارات' : 'اختيار جهة الرسائل', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w400)),
          ]),
        ),
        Expanded(
          child: senders == null
              ? const Center(child: DotsSpinner(size: 34, color: CocoColors.brand))
              : Appear(
                  child: ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 120), children: [
                    if (!widget.apps) ...[
                    const ScreenHeading(title: 'من يرسل رسائل الاستلام؟', description: 'اختر جهة المحفظة أو البنك (مثل فودافون كاش أو انستا باي). يمكن اختيار أكثر من جهة.'),
                    if (_loadFailed) ...[
                      const EmptyCard(icon: LucideIcons.triangleAlert, title: 'تعذّرت قراءة جهات الرسائل', message: 'تأكد من السماح للتطبيق بقراءة الرسائل ثم حاول مرة أخرى.'),
                      const SizedBox(height: 10),
                      OutlinedButton(onPressed: _load, child: const Text('حاول مرة أخرى')),
                    ] else if (senders.isEmpty)
                      const EmptyCard(icon: LucideIcons.inbox, title: 'لا توجد رسائل', message: 'لم يُعثر على رسائل في صندوق الوارد بهذا الهاتف.')
                    else
                      for (final s in senders) _SenderTile(sender: s, chosen: _chosen.contains(s.address), onTap: () => setState(() => _chosen.contains(s.address) ? _chosen.remove(s.address) : _chosen.add(s.address))),
                    ] else ...[
                    const ScreenHeading(title: 'تطبيقات الإشعارات', description: 'اختر انستا باي وتطبيقات البنوك التي تصلك منها إشعارات التحويل.'),
                    if (_loadFailed) ...[
                      const EmptyCard(icon: LucideIcons.triangleAlert, title: 'تعذّرت قراءة تطبيقات الهاتف', message: 'حاول مرة أخرى.'),
                      const SizedBox(height: 10),
                      OutlinedButton(onPressed: _load, child: const Text('حاول مرة أخرى')),
                    ] else if (_apps.isEmpty)
                      const EmptyCard(icon: LucideIcons.bellRing, title: 'لا توجد تطبيقات', message: 'لم يُعثر على تطبيقات على هذا الهاتف.')
                    else
                      for (final a in _apps) _AppTile(app: a, chosen: _chosen.contains(a.label), onTap: () => setState(() => _chosen.contains(a.label) ? _chosen.remove(a.label) : _chosen.add(a.label))),
                    ],
                  ]),
                ),
        ),
      ]),
      bottomNavigationBar: SafeArea(
        minimum: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        child: FilledButton(
          onPressed: widget.apps ? (_appsLoaded ? _save : null) : (_chosen.isEmpty ? null : _save),
          // The apps step counts its apps only (the SMS senders are kept as they are).
          child: Text(widget.apps ? 'حفظ (${_apps.where((a) => _chosen.contains(a.label)).length})' : (_chosen.isEmpty ? 'اختر جهة واحدة على الأقل' : 'حفظ (${_chosen.length})')),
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
          color: chosen ? CocoColors.brandLight : CocoColors.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(CocoRadius.surface),
            side: BorderSide(color: chosen ? CocoColors.brand : CocoColors.border, width: chosen ? 1.5 : 1),
          ),
          child: InkWell(
            onTap: onTap,
            customBorder: RoundedRectangleBorder(borderRadius: BorderRadius.circular(CocoRadius.surface)),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Icon(chosen ? LucideIcons.squareCheck : LucideIcons.square, size: 22, color: chosen ? CocoColors.brand : CocoColors.muted),
                  const SizedBox(width: 10),
                  Expanded(child: Text(sender.address, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400))),
                  if (sender.likelyWallet)
                    Container(
                      margin: const EdgeInsetsDirectional.only(start: 8),
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(color: CocoColors.brand, borderRadius: BorderRadius.circular(CocoRadius.badge)),
                      child: const Text('محفظة غالبًا', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w400, color: Colors.white)),
                    ),
                ]),
                const SizedBox(height: 8),
                Text(sender.lastBody, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: CocoColors.text2, height: 1.5)),
                const SizedBox(height: 6),
                Text('عدد الرسائل: ${sender.count}', style: const TextStyle(fontSize: 12, color: CocoColors.muted)),
              ]),
            ),
          ),
        ),
      );
}

/// One app on the phone: its icon and name.
class _AppTile extends StatelessWidget {
  const _AppTile({required this.app, required this.chosen, required this.onTap});
  final NotificationApp app;
  final bool chosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Material(
          color: chosen ? CocoColors.brandLight : CocoColors.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(CocoRadius.surface),
            side: BorderSide(color: chosen ? CocoColors.brand : CocoColors.border, width: chosen ? 1.5 : 1),
          ),
          child: InkWell(
            onTap: onTap,
            customBorder: RoundedRectangleBorder(borderRadius: BorderRadius.circular(CocoRadius.surface)),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Row(children: [
                Icon(chosen ? LucideIcons.squareCheck : LucideIcons.square, size: 22, color: chosen ? CocoColors.brand : CocoColors.muted),
                const SizedBox(width: 10),
                if (app.icon != null) Image.memory(app.icon!, width: 32, height: 32, gaplessPlayback: true) else const Icon(LucideIcons.appWindow, size: 32, color: CocoColors.text2),
                const SizedBox(width: 8),
                Expanded(child: Text(app.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400))),
              ]),
            ),
          ),
        ),
      );
}
