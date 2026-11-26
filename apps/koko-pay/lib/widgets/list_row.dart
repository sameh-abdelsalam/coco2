import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../text/tatweel.dart';
import '../theme/koko_theme.dart';

/// One tappable row inside a card: an icon box, a title, a short line and a trailing tag or chevron.
/// Title, line and tag are static UI copy (tatweel); pass user data as [value] instead.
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
      borderRadius: BorderRadius.circular(KokoRadius.container),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: danger ? const Color(0xFFFDECF0) : KokoColors.brandLight,
              borderRadius: BorderRadius.circular(KokoRadius.icon),
            ),
            child: Icon(icon, size: 20, color: danger ? KokoColors.danger : KokoColors.brandLightText),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              KText(title, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: danger ? KokoColors.danger : KokoColors.text)),
              if (subtitle != null) KText(subtitle!, style: const TextStyle(fontSize: 13, color: KokoColors.text2)),
              if (value != null) Text(value!, style: const TextStyle(fontSize: 13, color: KokoColors.text2)),
            ]),
          ),
          if (tag != null)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(color: KokoColors.brandLight, borderRadius: BorderRadius.circular(KokoRadius.badge)),
              child: KText(tag!, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: KokoColors.brandLightText)),
            )
          else if (onTap != null && !danger)
            const Icon(LucideIcons.chevronLeft, size: 18, color: KokoColors.muted),
        ]),
      ),
    );
  }
}

/// A screen heading: the title and a short description, like the dashboard's page header.
/// [name] is user data shown after the title without tatweel.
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
            TextSpan(style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w900, color: KokoColors.text), children: [
              TextSpan(text: tatweel(title)),
              if (name != null && name!.isNotEmpty) TextSpan(text: ' $name'),
            ]),
          ),
          if (description != null) ...[
            const SizedBox(height: 4),
            KText(description!, style: const TextStyle(fontSize: 14, color: KokoColors.text2)),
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
          color: KokoColors.surface,
          borderRadius: BorderRadius.circular(KokoRadius.surface),
          border: Border.all(color: KokoColors.border),
        ),
        child: Column(children: [
          Icon(icon, size: 32, color: KokoColors.muted),
          const SizedBox(height: 10),
          KText(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          KText(message, textAlign: TextAlign.center, style: const TextStyle(fontSize: 13, color: KokoColors.text2, height: 1.6)),
        ]),
      );
}
