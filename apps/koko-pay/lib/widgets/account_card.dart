import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../auth/session.dart';
import '../theme/koko_theme.dart';

/// The signed-in store owner: name, role and email (owner, 2026-12-04: on the home page).
class AccountCard extends StatelessWidget {
  const AccountCard({super.key, required this.merchant});
  final Merchant merchant;

  @override
  Widget build(BuildContext context) {
    final m = merchant;
    return KokoCard(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Container(
            width: 56,
            height: 56,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: KokoColors.brand, borderRadius: BorderRadius.circular(KokoRadius.container)),
            child: Text(m.name.isEmpty ? 'k' : m.name.characters.first,
                style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w400)),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(m.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w400)),
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                decoration: BoxDecoration(color: KokoColors.brandLight, borderRadius: BorderRadius.circular(KokoRadius.badge)),
                child: Text(m.roleLabel, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w400, color: KokoColors.brandLightText)),
              ),
            ]),
          ),
        ]),
        const Padding(padding: EdgeInsets.symmetric(vertical: 14), child: Divider(height: 1, color: KokoColors.border)),
        Row(children: [
          const Icon(LucideIcons.mail, size: 17, color: KokoColors.muted),
          const SizedBox(width: 8),
          const Text('البريد الإلكتروني', style: TextStyle(fontSize: 13, color: KokoColors.text2)),
          const SizedBox(width: 12),
          Expanded(
            child: Align(
              alignment: AlignmentDirectional.centerEnd,
              child: Text(m.email,
                  textDirection: TextDirection.ltr,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w400, color: KokoColors.text)),
            ),
          ),
        ]),
      ]),
    );
  }
}
