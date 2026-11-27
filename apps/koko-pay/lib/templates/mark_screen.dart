import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:permission_handler/permission_handler.dart';

import '../reader/receipts.dart';
import '../setup/device.dart';
import '../setup/senders_screen.dart';
import '../setup/setup_store.dart';
import '../text/tatweel.dart';
import '../theme/koko_theme.dart';
import '../widgets/appear.dart';
import '../widgets/dots_spinner.dart';
import '../widgets/koko_route.dart';
import '../widgets/koko_sheet.dart';
import '../widgets/list_row.dart';
import 'receipt_template.dart';

/// Marking the amount and the transaction number on a real receipt (owner, 2026-11-26): the merchant
/// picks a recent message from the chosen senders, taps the amount, then the number, sees what the
/// template reads from the sender's other messages, and saves it.
/// [preset] opens straight on a message that waits for marking («مطلوب تحديد النصوص»).
Future<void> openMarkScreen(BuildContext context, SetupStore setup, {Unread? preset}) async {
  if (!setup.sendersDone) {
    final go = await showKokoSheet<bool>(
      context,
      const KokoSheet(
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
  if (!await Permission.sms.request().isGranted) return;
  await nav.push(KokoRoute<void>(MarkScreen(setup: setup, preset: preset)));
}

class MarkScreen extends StatefulWidget {
  const MarkScreen({super.key, required this.setup, this.preset});
  final SetupStore setup;
  final Unread? preset;

  @override
  State<MarkScreen> createState() => _MarkScreenState();
}

class _MarkScreenState extends State<MarkScreen> {
  List<SmsMessage>? _messages;
  SmsMessage? _chosen;
  int? _amountAt;
  int? _refAt;
  int? _phoneAt; // optional: the number the money came from

  @override
  void initState() {
    super.initState();
    final p = widget.preset;
    if (p != null) _chosen = SmsMessage(address: p.sender, body: p.body, date: p.receivedAt);
    smsFrom(widget.setup.senders, limit: 40).then((m) {
      if (mounted) setState(() => _messages = m);
    });
  }

  void _pick(SmsMessage m) => setState(() {
        _chosen = m;
        _amountAt = null;
        _refAt = null;
        _phoneAt = null;
      });

  void _tap(int i, String token) {
    if (_amountAt == null) {
      if (amountOf(token) != null) setState(() => _amountAt = i);
    } else if (_refAt == null && i != _amountAt) {
      if (refOf(token) != null) setState(() => _refAt = i);
    } else if (_refAt != null && _phoneAt == null && i != _amountAt && i != _refAt) {
      if (phoneOf(token) != null) setState(() => _phoneAt = i);
    }
  }

  ReceiptTemplate? get _template =>
      _chosen == null || _amountAt == null || _refAt == null ? null : ReceiptTemplate.fromTaps(_chosen!.address, _chosen!.body, _amountAt!, _refAt!, _phoneAt);

  Future<void> _save() async {
    final t = _template;
    if (t == null) return;
    final nav = Navigator.of(context);
    await widget.setup.addTemplate(t);
    if (!mounted) return;
    showKokoSheet<void>(context, const KokoSheet(tone: SheetTone.success, title: 'تم حفظ القالب', message: 'تُقرأ رسائل هذه الجهة بنفس الصياغة تلقائيًا.'));
    await Future<void>.delayed(const Duration(milliseconds: 1100));
    if (nav.canPop()) nav.pop();
    if (nav.canPop()) nav.pop();
  }

  @override
  Widget build(BuildContext context) {
    final messages = _messages;
    return Scaffold(
      body: Column(children: [
        Container(
          padding: EdgeInsets.fromLTRB(8, MediaQuery.viewPaddingOf(context).top + 8, 16, 10),
          decoration: const BoxDecoration(color: KokoColors.surface, border: Border(bottom: BorderSide(color: KokoColors.border))),
          child: Row(children: [
            IconButton(
              onPressed: () => _chosen == null ? Navigator.of(context).pop() : setState(() => _chosen = null),
              icon: const Icon(LucideIcons.arrowRight, color: KokoColors.text),
            ),
            const KText('تحديد المبلغ ورقم العملية', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w400)),
          ]),
        ),
        Expanded(
          child: messages == null
              ? const Center(child: DotsSpinner(size: 34, color: KokoColors.brand))
              : SmoothSwitcher(switchKey: _chosen == null ? 'list' : 'mark', child: _chosen == null ? _list(messages) : _marking()),
        ),
      ]),
      bottomNavigationBar: _chosen == null
          ? null
          : SafeArea(
              minimum: const EdgeInsets.fromLTRB(16, 0, 16, 12),
              child: FilledButton(onPressed: _template == null ? null : _save, child: const KText('حفظ القالب')),
            ),
    );
  }

  Widget _list(List<SmsMessage> messages) => ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 40), children: [
        const ScreenHeading(title: 'اختر رسالة استلام', description: 'رسالة حقيقية وصلت عند تحويل عميل، من الجهات التي اخترتها.'),
        if (messages.isEmpty)
          const EmptyCard(icon: LucideIcons.inbox, title: 'لا توجد رسائل من هذه الجهات', message: 'جرّب اختيار جهة أخرى، أو انتظر وصول رسالة تحويل ثم عُد هنا.')
        else
          for (final m in messages)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Material(
                color: KokoColors.surface,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(KokoRadius.surface - 6), side: const BorderSide(color: KokoColors.border)),
                child: InkWell(
                  onTap: () => _pick(m),
                  customBorder: RoundedRectangleBorder(borderRadius: BorderRadius.circular(KokoRadius.surface - 6)),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(m.address, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w400)),
                      const SizedBox(height: 6),
                      Text(m.body, maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: KokoColors.text2, height: 1.6)),
                    ]),
                  ),
                ),
              ),
            ),
      ]);

  Widget _marking() {
    final m = _chosen!;
    final tokens = tokenize(m.body);
    final step = _amountAt == null ? 'اضغط على المبلغ في الرسالة' : (_refAt == null ? 'اضغط على رقم العملية' : (_phoneAt == null ? 'اضغط على رقم المحوِّل إن وُجد، أو احفظ القالب' : 'راجع ما قُرئ ثم احفظ القالب'));
    final t = _template;
    final others = (_messages ?? const <SmsMessage>[]).where((x) => x.address == m.address).toList();
    final read = t == null ? 0 : others.where((x) => t.read(x.body) != null).length;
    return ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 40), children: [
      Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: KokoColors.brandLight, borderRadius: BorderRadius.circular(KokoRadius.container)),
        child: Row(children: [
          Icon(_refAt != null ? LucideIcons.circleCheck : LucideIcons.pointer, color: KokoColors.brandLightText, size: 22),
          const SizedBox(width: 10),
          Expanded(child: KText(step, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w400, color: KokoColors.brandLightText))),
          if (_amountAt != null)
            TextButton(
              onPressed: () => setState(() {
                _amountAt = null;
                _refAt = null;
                _phoneAt = null;
              }),
              child: const KText('إعادة'),
            ),
        ]),
      ),
      const SizedBox(height: 14),
      Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: KokoColors.surface, borderRadius: BorderRadius.circular(KokoRadius.surface - 6), border: Border.all(color: KokoColors.border)),
        child: Wrap(spacing: 6, runSpacing: 8, children: [
          for (var i = 0; i < tokens.length; i++) _Word(token: tokens[i], kind: i == _amountAt ? _Kind.amount : (i == _refAt ? _Kind.ref : (i == _phoneAt ? _Kind.phone : _Kind.none)), onTap: () => _tap(i, tokens[i])),
        ]),
      ),
      if (t != null) ...[
        const SizedBox(height: 14),
        KokoCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            _Read(label: 'المبلغ', value: '${t.read(m.body)?.amount.toStringAsFixed(2) ?? ''} ج.م'),
            const Divider(height: 20, color: KokoColors.border),
            _Read(label: 'رقم العملية', value: t.read(m.body)?.reference ?? ''),
            if (t.phone != null) ...[
              const Divider(height: 20, color: KokoColors.border),
              _Read(label: 'رقم المحوِّل', value: t.read(m.body)?.phone ?? ''),
            ],
            const Divider(height: 20, color: KokoColors.border),
            KText('قرأ القالب $read من ${others.length} رسائل من هذه الجهة.', style: const TextStyle(fontSize: 13, color: KokoColors.text2)),
          ]),
        ),
      ],
    ]);
  }
}

enum _Kind { none, amount, ref, phone }

/// One word of the receipt; words with a number can be tapped. User data, so no tatweel.
class _Word extends StatelessWidget {
  const _Word({required this.token, required this.kind, required this.onTap});
  final String token;
  final _Kind kind;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final hasNumber = RegExp(r'\d').hasMatch(token);
    final (bg, fg, border) = switch (kind) {
      _Kind.amount => (KokoColors.brand, Colors.white, KokoColors.brand),
      _Kind.ref => (KokoColors.text, Colors.white, KokoColors.text),
      _Kind.phone => (const Color(0xFF2563EB), Colors.white, const Color(0xFF2563EB)),
      _Kind.none => hasNumber ? (KokoColors.surface2, KokoColors.text, KokoColors.borderStrong) : (Colors.transparent, KokoColors.muted, Colors.transparent),
    };
    return GestureDetector(
      onTap: hasNumber ? onTap : null,
      child: AnimatedContainer(
        duration: KokoMotion.fast,
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(KokoRadius.badge), border: Border.all(color: border)),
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
        KText(label, style: const TextStyle(fontSize: 14, color: KokoColors.text2)),
        const Spacer(),
        Text(value, textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400)),
      ]);
}
