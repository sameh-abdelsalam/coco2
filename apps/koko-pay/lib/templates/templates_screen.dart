import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../setup/setup_store.dart';
import '../theme/koko_theme.dart';
import '../widgets/koko_route.dart';
import '../widgets/koko_sheet.dart';
import '../widgets/list_row.dart';
import 'mark_screen.dart';
import 'receipt_template.dart';

/// The saved message templates (owner, 2026-12-04): each with its sender and sample message, edited
/// by marking again or deleted after a confirm. Skipped wordings ("not a transfer") are listed too.
Future<void> openTemplatesScreen(BuildContext context, SetupStore setup) =>
    Navigator.of(context).push(KokoRoute<void>(TemplatesScreen(setup: setup)));

class TemplatesScreen extends StatelessWidget {
  const TemplatesScreen({super.key, required this.setup});
  final SetupStore setup;

  Future<void> _delete(BuildContext context, ReceiptTemplate t) async {
    final yes = await showKokoSheet<bool>(
      context,
      const KokoSheet(
        tone: SheetTone.error,
        icon: LucideIcons.trash2,
        title: 'حذف القالب',
        message: 'لن تُقرأ رسائل هذه الصياغة تلقائيًا بعد الحذف.',
        action: 'حذف',
        secondary: 'إلغاء',
      ),
    );
    if (yes == true) await setup.removeTemplate(t);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Column(children: [
          Container(
            padding: EdgeInsets.fromLTRB(8, MediaQuery.viewPaddingOf(context).top + 8, 16, 10),
            decoration: const BoxDecoration(color: KokoColors.surface, border: Border(bottom: BorderSide(color: KokoColors.border))),
            child: Row(children: [
              IconButton(onPressed: () => Navigator.of(context).pop(), icon: const Icon(LucideIcons.arrowRight, color: KokoColors.text)),
              const Text('قوالب الرسائل', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w400)),
            ]),
          ),
          Expanded(
            child: ListenableBuilder(
              listenable: setup,
              builder: (context, _) => ListView(padding: const EdgeInsets.fromLTRB(16, 14, 16, 40), children: [
                const ScreenHeading(title: 'قوالب الرسائل', description: 'كل قالب يقرأ رسائل جهة واحدة بنفس الصياغة.'),
                if (setup.templates.isEmpty)
                  const EmptyCard(icon: LucideIcons.textSelect, title: 'لا توجد قوالب بعد', message: 'أضف قالبًا من رسالة تحويل حقيقية.')
                else
                  for (final t in setup.templates.reversed) _TemplateCard(template: t, onEdit: () => openMarkScreen(context, setup, replace: t), onDelete: () => _delete(context, t)),
              ]),
            ),
          ),
        ]),
        bottomNavigationBar: SafeArea(
          minimum: const EdgeInsets.fromLTRB(16, 0, 16, 12),
          child: FilledButton(onPressed: () => openMarkScreen(context, setup), child: const Text('إضافة قالب')),
        ),
      );
}

class _TemplateCard extends StatelessWidget {
  const _TemplateCard({required this.template, required this.onEdit, required this.onDelete});
  final ReceiptTemplate template;
  final VoidCallback onEdit;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final t = template;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: KokoCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Text(t.sender, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w400))),
            Text(t.ignore ? 'ليست رسالة تحويل' : (t.phone != null ? 'المبلغ، الموبايل، رقم العملية' : 'المبلغ، رقم العملية'),
                style: const TextStyle(fontSize: 12, color: KokoColors.muted)),
          ]),
          if (t.outdated) ...[
            const SizedBox(height: 6),
            const Row(children: [
              Icon(LucideIcons.triangleAlert, size: 16, color: Color(0xFFB45309)),
              SizedBox(width: 6),
              Expanded(child: Text('قالب قديم: اضغط تعديل وحدد الرسالة من جديد لتفعيل الحماية.', style: TextStyle(fontSize: 12, color: Color(0xFFB45309)))),
            ]),
          ],
          const SizedBox(height: 8),
          Text(t.sample, maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: KokoColors.text2, height: 1.6)),
          const SizedBox(height: 6),
          Row(mainAxisAlignment: MainAxisAlignment.end, children: [
            if (!t.ignore) TextButton.icon(onPressed: onEdit, icon: const Icon(LucideIcons.pencil, size: 18), label: const Text('تعديل')),
            TextButton.icon(
              onPressed: onDelete,
              style: TextButton.styleFrom(foregroundColor: KokoColors.danger),
              icon: const Icon(LucideIcons.trash2, size: 18),
              label: const Text('حذف'),
            ),
          ]),
        ]),
      ),
    );
  }
}
