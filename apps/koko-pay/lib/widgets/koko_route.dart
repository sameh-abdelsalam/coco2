import 'package:flutter/material.dart';

import '../theme/koko_theme.dart';

/// A full page pushed over the app (lists too long for a sheet). It slides in whole and solid over
/// the page under it, never fading through it, so the two pages' texts never show at once (owner,
/// 2026-12-04). It keeps its motion when the phone's animations are turned off (see appear.dart).
class KokoRoute<T> extends PageRouteBuilder<T> {
  KokoRoute(Widget page)
      : super(
          transitionDuration: const Duration(milliseconds: 280),
          reverseTransitionDuration: const Duration(milliseconds: 240),
          pageBuilder: (_, __, ___) => page,
          transitionsBuilder: (context, a, _, child) {
            final t = CurvedAnimation(parent: a, curve: KokoMotion.curve, reverseCurve: Curves.easeInCubic);
            return SlideTransition(
              position: Tween(begin: const Offset(-1, 0), end: Offset.zero).animate(t),
              child: ColoredBox(color: KokoColors.page, child: child),
            );
          },
        );

  @override
  AnimationController createAnimationController() => AnimationController(
        duration: transitionDuration,
        reverseDuration: reverseTransitionDuration,
        vsync: navigator!,
        animationBehavior: AnimationBehavior.preserve,
      );
}
