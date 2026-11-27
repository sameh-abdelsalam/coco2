import 'package:flutter/material.dart';

import '../theme/koko_theme.dart';

/// A full page pushed over the app (lists too long for a sheet). It slides in from the start side
/// and fades, and keeps its motion when the phone's animations are turned off (see appear.dart).
class KokoRoute<T> extends PageRouteBuilder<T> {
  KokoRoute(Widget page)
      : super(
          transitionDuration: KokoMotion.slow,
          reverseTransitionDuration: KokoMotion.base,
          pageBuilder: (_, __, ___) => page,
          transitionsBuilder: (context, a, _, child) {
            final t = CurvedAnimation(parent: a, curve: KokoMotion.curve);
            return FadeTransition(
              opacity: t,
              child: SlideTransition(position: Tween(begin: const Offset(-0.06, 0), end: Offset.zero).animate(t), child: child),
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
