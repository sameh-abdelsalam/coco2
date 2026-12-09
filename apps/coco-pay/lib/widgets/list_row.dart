import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../theme/coco_theme.dart';

/// One tappable row inside a card: an icon box, a title, a short line and a trailing tag or chevron.
/// Title, line and tag are static UI copy; pass user data as [value] instead.
class ListRow extends StatelessWidget {
  const ListRow({super.key, required this.icon, required this.title, this.subtitle, this.value, this.tag, this.onTap, this.danger = false});
  final IconData icon;
  final String title;
  final String? subtitle;
  final String? value;
  final String? tag;
  final VoidCallback? onTap;
  final bool danger;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(CocoRadius.container),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: danger ? const Color(0xFFFDECF0) : CocoColors.brandLight,
              borderRadius: BorderRadius.circular(CocoRadius.icon),
            ),
            child: Icon(icon, size: 20, color: danger ? CocoColors.danger : CocoColors.brandLightText),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w400, color: danger ? CocoColors.danger : CocoColors.text)),
              if (subtitle != null) Text(subtitle!, style: const TextStyle(fontSize: 13, color: CocoColors.text2)),
              if (value != null) Text(value!, style: const TextStyle(fontSize: 13, color: CocoColors.text2)),
            ]),
          ),
          if (tag != null)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(color: CocoColors.brandLight, borderRadius: BorderRadius.circular(CocoRadius.badge)),
              child: Text(tag!, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w400, color: CocoColors.brandLightText)),
            )
          else if (onTap != null && !danger)
            const Icon(LucideIcons.chevronLeft, size: 18, color: CocoColors.muted),
        ]),
      ),
    );
  }
}

/// A screen heading: the title and a short description, like the dashboard's page header.
/// [name] is user data shown after the title.
class ScreenHeading extends StatelessWidget {
  const ScreenHeading({super.key, required this.title, this.name, this.description});
  final String title;
  final String? name;
  final String? description;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 8, 4, 16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text.rich(
            TextSpan(style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w400, color: CocoColors.text), children: [
              TextSpan(text: title),
              if (name != null && name!.isNotEmpty) TextSpan(text: ' $name'),
            ]),
          ),
          if (description != null) ...[
            const SizedBox(height: 4),
            Text(description!, style: const TextStyle(fontSize: 14, color: CocoColors.text2)),
          ],
        ]),
      );
}

/// An empty list: an icon, a title and a short line, inside a card.
class EmptyCard extends StatelessWidget {
  const EmptyCard({super.key, required this.icon, required this.title, required this.message});
  final IconData icon;
  final String title;
  final String message;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 32),
        decoration: BoxDecoration(
          color: CocoColors.surface,
          borderRadius: BorderRadius.circular(CocoRadius.surface),
          border: Border.all(color: CocoColors.border),
        ),
        child: Column(children: [
          Icon(icon, size: 32, color: CocoColors.muted),
          const SizedBox(height: 10),
          Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400)),
          const SizedBox(height: 4),
          Text(message, textAlign: TextAlign.center, style: const TextStyle(fontSize: 13, color: CocoColors.text2, height: 1.6)),
        ]),
      );
}
