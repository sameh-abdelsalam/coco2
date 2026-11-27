import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';

import '../text/tatweel.dart';
import '../theme/koko_theme.dart';

/// The platform's contact links (owner, 2026-11-26): WhatsApp with its official icon and brand
/// green, Facebook, and the website. Set the addresses in [kokoContacts]; an empty one is hidden.
class KokoContacts {
  const KokoContacts({required this.whatsapp, required this.facebook, required this.website});

  /// International digits without + (for example 201000000000).
  final String whatsapp;
  final String facebook;
  final String website;
}

const kokoContacts = KokoContacts(whatsapp: '201035036657', facebook: 'https://www.facebook.com/KokoOrders', website: 'https://kokoorders.online');

class ContactLinks extends StatelessWidget {
  const ContactLinks({super.key});

  @override
  Widget build(BuildContext context) {
    final c = kokoContacts;
    final links = [
      if (c.whatsapp.isNotEmpty) (FontAwesomeIcons.whatsapp, const Color(0xFF25D366), 'واتساب', 'https://wa.me/${c.whatsapp}'),
      if (c.facebook.isNotEmpty) (FontAwesomeIcons.facebookF, const Color(0xFF1877F2), 'فيسبوك', c.facebook),
      if (c.website.isNotEmpty) (LucideIcons.globe, KokoColors.text, 'الموقع', c.website),
    ];
    return Column(children: [
      const KText('تواصل مع كوكو أوردرز', style: TextStyle(fontSize: 13, color: KokoColors.muted)),
      const SizedBox(height: 12),
      Row(mainAxisAlignment: MainAxisAlignment.center, children: [
        for (final (icon, color, label, url) in links)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Semantics(
              button: true,
              label: label,
              child: Material(
                color: KokoColors.surface,
                shape: const CircleBorder(side: BorderSide(color: KokoColors.border)),
                child: InkWell(
                  customBorder: const CircleBorder(),
                  onTap: () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication),
                  child: SizedBox.square(dimension: 50, child: Icon(icon, size: 22, color: color)),
                ),
              ),
            ),
          ),
      ]),
    ]);
  }
}
