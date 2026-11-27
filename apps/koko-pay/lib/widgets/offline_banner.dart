import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../text/tatweel.dart';
import '../theme/koko_theme.dart';

/// A strip under the header while the phone has no internet (owner, 2026-11-26). The permanent
/// notification says the same (KokoService.kt). Receipts read meanwhile wait on the phone.
class OfflineBanner extends StatefulWidget {
  const OfflineBanner({super.key});

  @override
  State<OfflineBanner> createState() => _OfflineBannerState();
}

class _OfflineBannerState extends State<OfflineBanner> {
  bool _offline = false;
  StreamSubscription<List<ConnectivityResult>>? _sub;

  @override
  void initState() {
    super.initState();
    final c = Connectivity();
    c.checkConnectivity().then(_set);
    _sub = c.onConnectivityChanged.listen(_set);
  }

  void _set(List<ConnectivityResult> r) {
    final offline = r.isEmpty || r.every((x) => x == ConnectivityResult.none);
    if (mounted && offline != _offline) setState(() => _offline = offline);
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedSize(
        duration: KokoMotion.base,
        curve: KokoMotion.curve,
        child: !_offline
            ? const SizedBox(width: double.infinity)
            : Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                color: const Color(0xFFFFF4E5),
                child: const Row(children: [
                  Icon(LucideIcons.wifiOff, size: 18, color: Color(0xFFB45309)),
                  SizedBox(width: 10),
                  Expanded(
                    child: KText('لا يوجد اتصال بالإنترنت. تُحفظ رسائل التحويلات وتُرسل عند عودة الاتصال.',
                        style: TextStyle(fontSize: 13, color: Color(0xFF7C3A06), height: 1.5)),
                  ),
                ]),
              ),
      );
}
