import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../widgets/list_row.dart';

/// Transfers read on this phone and their match result. Filled once reading starts (phase P4).
class TransfersScreen extends StatelessWidget {
  const TransfersScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 120), children: const [
      ScreenHeading(title: 'التحويلات', description: 'كل تحويل قرأه الهاتف ونتيجة مطابقته'),
      EmptyCard(
        icon: LucideIcons.arrowLeftRight,
        title: 'لا توجد تحويلات بعد',
        message: 'بعد تفعيل القراءة تظهر هنا التحويلات المؤكدة وغير المطابقة والرسائل التي تحتاج تحديد النصوص.',
      ),
    ]);
  }
}
