import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../reader/receipts.dart';
import '../setup/setup_store.dart';
import '../templates/mark_screen.dart';
import '../theme/coco_theme.dart';
import '../widgets/list_row.dart';

/// Transfers read on this phone and where each stands (written by the background reader), and the
/// messages that need the amount and number marked. Refreshed every few seconds while open.
class TransfersScreen extends StatefulWidget {
  const TransfersScreen({super.key, required this.setup, this.searching = false});
  final SetupStore setup;

  /// The search box is open (the header's search button).
  final bool searching;

  @override
  State<TransfersScreen> createState() => _TransfersScreenState();
}

class _TransfersScreenState extends State<TransfersScreen> {
  static const _device = MethodChannel('coco/device');
  ReceiptLog? _log;
  Timer? _timer;
  String _query = '';

  @override
  void didUpdateWidget(TransfersScreen old) {
    super.didUpdateWidget(old);
    if (!widget.searching) _query = ''; // a closed box never hides transfers
  }

  @override
  void initState() {
    super.initState();
    _load();
    _timer = Timer.periodic(const Duration(seconds: 15), (_) => _load());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    final log = await ReceiptLog.load();
    if (mounted) setState(() => _log = log);
  }

  Future<void> _kick() async {
    try {
      await _device.invokeMethod<void>('kick');
    } catch (_) {}
  }

  Future<void> _mark(Unread u) async {
    await openMarkScreen(context, widget.setup, preset: u);
    await _kick(); // the reader reads the waiting messages again with the new template
    await Future<void>.delayed(const Duration(milliseconds: 600));
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final log = _log;
    final found = findReceipts(log?.receipts ?? const [], _query);
    return RefreshIndicator(
      color: CocoColors.brand,
      onRefresh: () async {
        await _kick();
        await Future<void>.delayed(const Duration(milliseconds: 600));
        await _load();
      },
      child: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 120), children: [
        if (widget.searching) ...[
          TextField(
            autofocus: true,
            onChanged: (v) => setState(() => _query = v),
            decoration: const InputDecoration(
              hintText: 'المبلغ أو رقم العملية أو الموبايل أو الطلب',
              prefixIcon: Icon(LucideIcons.search, size: 18, color: CocoColors.muted),
            ),
          ),
          const SizedBox(height: 12),
        ],
        if (_query.trim().isEmpty && log != null && log.unread.isNotEmpty) ...[
          _Section(title: 'مطلوب تحديد النصوص', count: log.unread.length, amber: true),
          for (final u in log.unread.reversed) _UnreadCard(unread: u, onMark: () => _mark(u)),
          const SizedBox(height: 8),
        ],
        if (log == null)
          const SizedBox.shrink()
        else if (log.receipts.isEmpty)
          const EmptyCard(
            icon: LucideIcons.arrowLeftRight,
            title: 'لا توجد تحويلات بعد',
            message: 'عند وصول رسالة استلام من الجهات المختارة يقرؤها الهاتف ويرسلها للمطابقة، وتظهر هنا.',
          )
        else if (found.isEmpty)
          const EmptyCard(icon: LucideIcons.search, title: 'لا توجد نتائج', message: 'اكتب المبلغ أو رقم العملية أو رقم الموبايل أو رقم الطلب.')
        else ...[
          _Section(title: 'التحويلات المقروءة', count: found.length),
          for (final r in found) _ReceiptCard(receipt: r),
        ],
      ]),
    );
  }
}

class _Section extends StatelessWidget {
  const _Section({required this.title, required this.count, this.amber = false});
  final String title;
  final int count;
  final bool amber;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 4, 4, 10),
        child: Row(children: [
          Text(title, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w400, color: amber ? const Color(0xFFB45309) : CocoColors.text)),
          const SizedBox(width: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
            decoration: BoxDecoration(color: amber ? const Color(0xFFFFF4E5) : CocoColors.surface2, borderRadius: BorderRadius.circular(CocoRadius.badge)),
            child: Text('$count', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w400)),
          ),
        ]),
      );
}

class _UnreadCard extends StatelessWidget {
  const _UnreadCard({required this.unread, required this.onMark});
  final Unread unread;
  final VoidCallback onMark;

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: const Color(0xFFFFF8EE),
          borderRadius: BorderRadius.circular(CocoRadius.surface),
          border: Border.all(color: const Color(0xFFF5C27A)),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            const Icon(LucideIcons.textSelect, size: 18, color: Color(0xFFB45309)),
            const SizedBox(width: 8),
            Expanded(child: Text(unread.sender, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w400))),
            Text(_time(unread.receivedAt), style: const TextStyle(fontSize: 12, color: CocoColors.muted)),
          ]),
          const SizedBox(height: 8),
          Text(unread.body, maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: CocoColors.text2, height: 1.6)),
          const SizedBox(height: 10),
          FilledButton.icon(
            onPressed: onMark,
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(44)),
            icon: const Icon(LucideIcons.pointer, size: 18),
            label: const Text('تحديد المبلغ ورقم العملية'),
          ),
        ]),
      );
}

class _ReceiptCard extends StatelessWidget {
  const _ReceiptCard({required this.receipt});
  final Receipt receipt;

  @override
  Widget build(BuildContext context) {
    final r = receipt;
    final (label, color, icon) = switch (r.state) {
      ReceiptState.matched => (r.orderNumber.isEmpty ? 'تم التأكيد للطلب' : 'تم التأكيد للطلب ${r.orderNumber}', CocoColors.brand, LucideIcons.circleCheck),
      ReceiptState.sent when r.suspect => ('مصدر الرسالة غير مؤكد، يُراجع الطلب يدويًا', const Color(0xFFB45309), LucideIcons.shieldAlert),
      ReceiptState.sent => ('أُرسل، ينتظر طلبًا مطابقًا', const Color(0xFF2563EB), LucideIcons.clock),
      ReceiptState.waiting => (r.error.isEmpty ? 'في انتظار الاتصال' : r.error, const Color(0xFFB45309), LucideIcons.wifiOff),
      ReceiptState.failed => (r.error.isEmpty ? 'رفضه الخادم' : r.error, CocoColors.danger, LucideIcons.circleX),
    };
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: CocoColors.surface, borderRadius: BorderRadius.circular(CocoRadius.surface), border: Border.all(color: CocoColors.border)),
      child: Row(children: [
        Container(
          width: 44,
          height: 44,
          decoration: BoxDecoration(color: color.withOpacity(0.1), borderRadius: BorderRadius.circular(CocoRadius.icon)),
          child: Icon(icon, color: color, size: 21),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Text('${formatAmount(r.amountPiasters)} ج.م', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w400)),
              if (r.number.isNotEmpty) ...[
                const SizedBox(width: 8),
                Text(r.number, textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w400, color: CocoColors.muted)),
              ],
            ]),
            Text('رقم العملية ${r.reference}', style: const TextStyle(fontSize: 13, color: CocoColors.text2)),
            Text('${r.sender}  ${_time(r.receivedAt)}', style: const TextStyle(fontSize: 12, color: CocoColors.muted)),
          ]),
        ),
        const SizedBox(width: 8),
        Container(
          constraints: const BoxConstraints(maxWidth: 110),
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(color: color.withOpacity(0.1), borderRadius: BorderRadius.circular(CocoRadius.badge)),
          child: Text(label, textAlign: TextAlign.center, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w400, color: color)),
        ),
      ]),
    );
  }
}

String _time(DateTime t) {
  final l = t.toLocal();
  String two(int n) => n.toString().padLeft(2, '0');
  // 12 hours with AM/PM, like everywhere else in the platform.
  final hour = l.hour % 12 == 0 ? 12 : l.hour % 12;
  return '${two(l.day)}/${two(l.month)} $hour:${two(l.minute)} ${l.hour < 12 ? 'AM' : 'PM'}';
}
