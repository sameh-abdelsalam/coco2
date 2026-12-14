import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:permission_handler/permission_handler.dart';

import '../reader/receipts.dart';
import '../setup/device.dart';
import '../setup/senders_screen.dart';
import '../setup/setup_store.dart';
import '../theme/coco_theme.dart';
import '../widgets/appear.dart';
import '../widgets/dots_spinner.dart';
import '../widgets/coco_route.dart';
import '../widgets/coco_sheet.dart';
import '../widgets/list_row.dart';
import 'receipt_template.dart';

/// Marking a real receipt (owner, 2026-12-04): the merchant picks the sender, then one of its
/// messages (SMS, and notifications waiting for marking), then taps the amount, the sender's mobile
/// (only when the message carries one: wallets; InstaPay and banks do not) and the transaction
/// number. A message that is not a transfer (an offer, a balance enquiry) is marked as such and its
/// wording is skipped from then on. [preset] opens on a message waiting for marking; [replace] is a
/// template being edited, removed when the new one is saved.
Future<void> openMarkScreen(BuildContext context, SetupStore setup, {Unread? preset, ReceiptTemplate? replace}) async {
  if (!setup.sendersDone) {
    final go = await showCocoSheet<bool>(
      context,
      const CocoSheet(
        tone: SheetTone.info,
        icon: LucideIcons.inbox,
        title: 'اختر جهة الرسائل أولًا',
        message: 'يُحدد المبلغ ورقم العملية على رسالة حقيقية من جهة المحفظة.',
        action: 'اختيار الجهة',
        secondary: 'إلغاء',
      ),
    );
    if (go == true && context.mounted) await openSendersScreen(context, setup);
    return;
  }
  final nav = Navigator.of(context);
  // A waiting notification needs no SMS permission; an SMS list does, and a refusal says why
  // instead of silently doing nothing.
  if (preset?.source != 'notification' && !await Permission.sms.request().isGranted) {
    if (context.mounted) {
      await showCocoSheet<void>(
        context,
        const CocoSheet(
          tone: SheetTone.error,
          icon: LucideIcons.shieldAlert,
          title: 'إذن الرسائل مطلوب',
          message: 'يحتاج التطبيق هذا الإذن ليعرض رسائل الجهات التي اخترتها، لتحديد المبلغ ورقم العملية عليها.',
          action: 'حسنًا',
        ),
      );
    }
    return;
  }
  await nav.push(CocoRoute<void>(MarkScreen(setup: setup, preset: preset, replace: replace)));
}

class MarkScreen extends StatefulWidget {
  const MarkScreen({super.key, required this.setup, this.preset, this.replace});
  final SetupStore setup;
  final Unread? preset;
  final ReceiptTemplate? replace;

  @override
  State<MarkScreen> createState() => _MarkScreenState();
}

class _MarkScreenState extends State<MarkScreen> {
  List<String> _senders = const [];
  List<Unread> _waiting = const [];
  String? _sender;
  List<SmsMessage>? _messages;
  bool _readFailed = false;

  /// The chosen notification apps among the senders: they have no SMS, only caught notifications.
  Set<String> _apps = const {};
  bool _isApp(String s) => _apps.contains(s);
  SmsMessage? _chosen;
  int? _amountAt;
  int? _phoneAt;
  int? _refAt;

  @override
  void initState() {
    super.initState();
    _senders = widget.setup.senders;
    chosenAppLabels().then((a) {
      if (mounted) setState(() => _apps = a);
    });
    ReceiptLog.load().then((log) {
      if (!mounted) return;
      setState(() {
        _waiting = log.unread;
        // Notification apps have no SMS list: they show once a message of theirs waits for marking.
        _senders = {...widget.setup.senders, ...log.unread.map((u) => u.sender)}.toList();
      });
    });
    final p = widget.preset;
    if (p != null) {
      _sender = p.sender;
      _load(p.sender);
      _chosen = SmsMessage(address: p.sender, body: p.body, date: p.receivedAt, center: p.center);
    } else if (widget.replace != null) {
      _sender = widget.replace!.sender;
      _load(_sender!);
    }
  }

  void _openSender(String sender) {
    setState(() {
      _sender = sender;
      _messages = null;
    });
    _load(sender);
  }

  Future<void> _load(String sender) async {
    // A failed phone read still shows the messages the app already caught, and says it failed
    // with a retry, never an endless spinner or a silent empty list.
    var sms = <SmsMessage>[];
    var failed = false;
    // An app has no SMS: only its caught notifications are listed.
    final app = (await chosenAppLabels()).contains(sender);
    if (!app) {
      try {
        sms = await smsFrom([sender], limit: 40);
      } catch (_) {
        failed = true;
      }
    }
    var waiting = <SmsMessage>[];
    try {
      final log = await ReceiptLog.load();
      waiting = log.unread.where((u) => u.sender == sender).map((u) => SmsMessage(address: u.sender, body: u.body, date: u.receivedAt, center: u.center)).toList();
    } catch (_) {
      failed = true;
    }
    final all = [...sms, ...waiting.where((w) => !sms.any((m) => m.body == w.body))]..sort((a, b) => b.date.compareTo(a.date));
    if (mounted && _sender == sender) {
      setState(() {
        _messages = all;
        _readFailed = failed;
      });
    }
  }

  void _retry() {
    setState(() => _messages = null);
    _load(_sender!);
  }

  void _pick(SmsMessage m) => setState(() {
        _chosen = m;
        _reset();
      });

  void _reset() {
    _amountAt = null;
    _phoneAt = null;
    _refAt = null;
  }

  bool get _needsPhone => _chosen != null && hasPhone(_chosen!.body);

  /// Taps go in order: the amount, the mobile (when the message has one), the transaction number.
  void _tap(int i, String token) {
    if (_amountAt == null) {
      if (piastersOf(token) != null) setState(() => _amountAt = i);
    } else if (_needsPhone && _phoneAt == null) {
      if (i != _amountAt && phoneOf(token) != null) setState(() => _phoneAt = i);
    } else if (_refAt == null && i != _amountAt && i != _phoneAt) {
      if (refOf(token) != null) setState(() => _refAt = i);
    }
  }

  ReceiptTemplate? get _template => _chosen == null || _amountAt == null || _refAt == null
      ? null
      : ReceiptTemplate.fromTaps(_chosen!.address, _chosen!.body, _amountAt!, _refAt!, _phoneAt, _chosen!.center);

  Future<void> _store(ReceiptTemplate t, String title, String message) async {
    final nav = Navigator.of(context);
    final old = widget.replace;
    if (old != null) await widget.setup.removeTemplate(old);
    await widget.setup.addTemplate(t);
    if (!mounted) return;
    showCocoSheet<void>(context, CocoSheet(tone: SheetTone.success, title: title, message: message), dismissible: false);
    await Future<void>.delayed(const Duration(milliseconds: 1100));
    if (nav.canPop()) nav.pop();
    if (nav.canPop()) nav.pop();
  }

  Future<void> _save() async {
    final t = _template;
    if (t != null) await _store(t, 'تم حفظ القالب', 'تُقرأ رسائل هذه الجهة بنفس الصياغة تلقائيًا.');
  }

  Future<void> _notTransfer() async {
    final m = _chosen;
    if (m == null) return;
    // A wording a receipt template already reads may be a real receipt wording: skipping it
    // stops those receipts too, so the merchant confirms knowing that.
    if (readWith(widget.setup.templates, m.address, m.body) != null) {
      final yes = await showCocoSheet<bool>(
        context,
        const CocoSheet(
          tone: SheetTone.error,
          icon: LucideIcons.triangleAlert,
          title: 'هذه الصياغة تُقرأ كتحويل',
          message: 'يوجد قالب يقرأ رسائل بهذه الصياغة كتحويلات. إذا حُفظت كليست تحويلًا فلن تُقرأ التحويلات بهذه الصياغة أيضًا.',
          action: 'ليست رسالة تحويل',
          secondary: 'إلغاء',
        ),
      );
      if (yes != true || !mounted) return;
    }
    await _store(ReceiptTemplate.skip(m.address, m.body), 'تم الحفظ', 'لن تظهر الرسائل بهذه الصياغة مرة أخرى.');
  }

  void _back() {
    if (_chosen != null && widget.preset == null) return setState(() => _chosen = null);
    if (_sender != null && _chosen == null && widget.replace == null) return setState(() => _sender = null);
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final view = _sender == null ? 'senders' : (_chosen == null ? 'list' : 'mark');
    return Scaffold(
      body: Column(children: [
        Container(
          padding: EdgeInsets.fromLTRB(8, MediaQuery.viewPaddingOf(context).top + 8, 16, 10),
          decoration: const BoxDecoration(color: CocoColors.surface, border: Border(bottom: BorderSide(color: CocoColors.border))),
          child: Row(children: [
            IconButton(onPressed: _back, icon: const Icon(LucideIcons.arrowRight, color: CocoColors.text)),
            const Text('تحديد المبلغ ورقم العملية', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w400)),
          ]),
        ),
        Expanded(
          child: SmoothSwitcher(
            switchKey: view,
            child: switch (view) {
              'senders' => _senderList(),
              'list' => _messages == null ? const Center(child: DotsSpinner(size: 34, color: CocoColors.brand)) : _list(_messages!),
              _ => _marking(),
            },
          ),
        ),
      ]),
      bottomNavigationBar: _chosen == null
          ? null
          : SafeArea(
              minimum: const EdgeInsets.fromLTRB(16, 0, 16, 12),
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                FilledButton(onPressed: _template == null ? null : _save, child: const Text('حفظ القالب')),
                const SizedBox(height: 6),
                TextButton(onPressed: _notTransfer, child: const Text('هذه ليست رسالة تحويل')),
              ]),
            ),
    );
  }

  Widget _senderList() => ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 40), children: [
        const ScreenHeading(title: 'اختر الجهة', description: 'الجهة التي تصل منها رسائل أو إشعارات التحويل.'),
        for (final s in _senders)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: ListRow(
              icon: _isApp(s) ? LucideIcons.bellRing : LucideIcons.inbox,
              title: s,
              subtitle: _isApp(s) ? 'إشعارات تطبيق' : 'رسائل SMS',
              value: _waiting.any((u) => u.sender == s) ? '${_isApp(s) ? 'إشعارات' : 'رسائل'} تحتاج تحديد: ${_waiting.where((u) => u.sender == s).length}' : null,
              onTap: () => _openSender(s),
            ),
          ),
      ]);

  Widget _list(List<SmsMessage> messages) => ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 40), children: [
        ScreenHeading(title: _isApp(_sender ?? '') ? 'اختر إشعار التحويل' : 'اختر رسالة التحويل', name: _sender, description: _isApp(_sender ?? '') ? 'إشعار حقيقي وصل عند تحويل عميل.' : 'رسالة حقيقية وصلت عند تحويل عميل.'),
        if (_readFailed) ...[
          const EmptyCard(icon: LucideIcons.triangleAlert, title: 'تعذّرت قراءة رسائل الهاتف', message: 'تأكد من السماح للتطبيق بقراءة الرسائل ثم حاول مرة أخرى.'),
          const SizedBox(height: 10),
          OutlinedButton(onPressed: _retry, child: const Text('حاول مرة أخرى')),
          const SizedBox(height: 14),
        ],
        if (messages.isEmpty && !_readFailed && _isApp(_sender ?? ''))
          const EmptyCard(icon: LucideIcons.bellRing, title: 'لا توجد إشعارات تحويل بعد', message: 'تظهر هنا إشعارات التحويل التي تصل من هذا التطبيق، فانتظر وصول تحويل ثم عُد هنا.')
        else if (messages.isEmpty && !_readFailed)
          const EmptyCard(icon: LucideIcons.inbox, title: 'لا توجد رسائل من هذه الجهة', message: 'انتظر وصول رسالة تحويل ثم عُد هنا.')
        else
          for (final m in messages)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Material(
                color: CocoColors.surface,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(CocoRadius.surface), side: const BorderSide(color: CocoColors.border)),
                child: InkWell(
                  onTap: () => _pick(m),
                  customBorder: RoundedRectangleBorder(borderRadius: BorderRadius.circular(CocoRadius.surface)),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Text(m.body, maxLines: 4, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: CocoColors.text2, height: 1.6)),
                  ),
                ),
              ),
            ),
      ]);

  Widget _marking() {
    final m = _chosen!;
    final tokens = tokenize(m.body);
    final step = _amountAt == null
        ? 'اضغط على المبلغ في الرسالة'
        : (_needsPhone && _phoneAt == null ? 'اضغط على رقم موبايل المحوِّل' : (_refAt == null ? 'اضغط على رقم العملية' : 'راجع ما قُرئ ثم احفظ القالب'));
    final t = _template;
    final read = t?.read(m.body);
    final others = (_messages ?? const <SmsMessage>[]).where((x) => x.address == m.address).toList();
    final count = t == null ? 0 : others.where((x) => t.read(x.body) != null).length;
    return ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 40), children: [
      Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: CocoColors.brandLight, borderRadius: BorderRadius.circular(CocoRadius.container)),
        child: Row(children: [
          Icon(_refAt != null ? LucideIcons.circleCheck : LucideIcons.pointer, color: CocoColors.brandLightText, size: 22),
          const SizedBox(width: 10),
          Expanded(child: Text(step, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w400, color: CocoColors.brandLightText))),
          if (_amountAt != null) TextButton(onPressed: () => setState(_reset), child: const Text('إعادة')),
        ]),
      ),
      const SizedBox(height: 14),
      Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: CocoColors.surface, borderRadius: BorderRadius.circular(CocoRadius.surface), border: Border.all(color: CocoColors.border)),
        child: Wrap(spacing: 6, runSpacing: 8, children: [
          for (var i = 0; i < tokens.length; i++)
            _Word(token: tokens[i], kind: i == _amountAt ? _Kind.amount : (i == _refAt ? _Kind.ref : (i == _phoneAt ? _Kind.phone : _Kind.none)), onTap: () => _tap(i, tokens[i])),
        ]),
      ),
      if (t != null) ...[
        const SizedBox(height: 14),
        CocoCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            _Read(label: 'المبلغ', value: read == null ? '' : '${formatAmount(read.amountPiasters)} ج.م'),
            if (t.phone != null) ...[
              const Divider(height: 20, color: CocoColors.border),
              _Read(label: 'رقم المحوِّل', value: read?.phone ?? ''),
            ],
            const Divider(height: 20, color: CocoColors.border),
            _Read(label: 'رقم العملية', value: read?.reference ?? ''),
            const Divider(height: 20, color: CocoColors.border),
            Text('قرأ القالب $count من ${others.length} رسائل من هذه الجهة.', style: const TextStyle(fontSize: 13, color: CocoColors.text2)),
          ]),
        ),
      ],
    ]);
  }
}

enum _Kind { none, amount, ref, phone }

/// One word of the receipt; words with a number can be tapped. User data.
class _Word extends StatelessWidget {
  const _Word({required this.token, required this.kind, required this.onTap});
  final String token;
  final _Kind kind;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final hasNumber = RegExp(r'\d').hasMatch(token);
    final (bg, fg, border) = switch (kind) {
      _Kind.amount => (CocoColors.brand, Colors.white, CocoColors.brand),
      _Kind.ref => (CocoColors.text, Colors.white, CocoColors.text),
      _Kind.phone => (const Color(0xFF2563EB), Colors.white, const Color(0xFF2563EB)),
      _Kind.none => hasNumber ? (CocoColors.surface2, CocoColors.text, CocoColors.borderStrong) : (Colors.transparent, CocoColors.muted, Colors.transparent),
    };
    return GestureDetector(
      onTap: hasNumber ? onTap : null,
      child: AnimatedContainer(
        duration: CocoMotion.fast,
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(CocoRadius.badge), border: Border.all(color: border)),
        child: Text(token, style: TextStyle(fontSize: 15, color: fg, fontWeight: kind == _Kind.none ? FontWeight.w400 : FontWeight.w400)),
      ),
    );
  }
}

class _Read extends StatelessWidget {
  const _Read({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Row(children: [
        Text(label, style: const TextStyle(fontSize: 14, color: CocoColors.text2)),
        const Spacer(),
        Text(value, textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400)),
      ]);
}
