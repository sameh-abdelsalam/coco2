import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../theme/coco_theme.dart';

/// The platform logo (owner, 2026-12-07): the text «كوكو أوردرز», «كوكو» in brand green and «أوردرز» in
/// the text color, with الحروف المرسلة (ss01). The same text logo as everywhere else.
class BrandName extends StatelessWidget {
  const BrandName({super.key, this.size = 22});
  final double size;

  @override
  Widget build(BuildContext context) => Text.rich(
        TextSpan(style: TextStyle(fontSize: size, fontWeight: FontWeight.w500, fontFeatures: const [FontFeature.enable('ss01')]), children: [
          TextSpan(text: 'كوكو', style: const TextStyle(color: CocoColors.brand)),
          const TextSpan(text: ' '),
          TextSpan(text: 'أوردرز', style: const TextStyle(color: CocoColors.text)),
        ]),
        textAlign: TextAlign.center,
      );
}

/// The top header of the signed-in app: search on the right, the platform name in the middle and
/// the notifications bell on the left.
class AppHeader extends StatelessWidget {
  const AppHeader({super.key, required this.onSearch, required this.onNotifications});
  final VoidCallback onSearch;
  final VoidCallback onNotifications;

  @override
  Widget build(BuildContext context) => Container(
        padding: EdgeInsets.fromLTRB(16, MediaQuery.viewPaddingOf(context).top + 8, 16, 8),
        decoration: const BoxDecoration(color: CocoColors.surface, border: Border(bottom: BorderSide(color: CocoColors.border))),
        child: Row(children: [
          _HeaderButton(icon: LucideIcons.search, label: 'بحث', onTap: onSearch),
          const Expanded(child: BrandName()),
          _HeaderButton(icon: LucideIcons.bell, label: 'الإشعارات', onTap: onNotifications),
        ]),
      );
}

/// A plain header icon, without a box around it (owner, 2026-11-26); the tap area stays 46 wide.
class _HeaderButton extends StatelessWidget {
  const _HeaderButton({required this.icon, required this.label, required this.onTap});
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: label,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: SizedBox.square(dimension: 46, child: Icon(icon, size: 24, color: CocoColors.text)),
        ),
      );
}
