import 'package:flutter/material.dart';

import '../theme/coco_theme.dart';

/// The app's motion always plays, even when the phone's animation scale is turned off in the
/// developer options (owner, 2026-11-26): Android then reports "disable animations" and Flutter
/// would cut every animation to 5% of its time, so every controller here uses
/// [AnimationBehavior.preserve]. Opacity and transform only, like the dashboard's motion system.

AnimationController cocoController(TickerProvider vsync, [Duration duration = CocoMotion.slow]) =>
    AnimationController(vsync: vsync, duration: duration, animationBehavior: AnimationBehavior.preserve);

/// Entrance motion (the dashboard's motion-enter): the whole screen fades in and rises a little,
/// in one soft move (the owner found sections appearing one by one choppy).
class Appear extends StatefulWidget {
  const Appear({super.key, required this.child});
  final Widget child;

  @override
  State<Appear> createState() => _AppearState();
}

class _AppearState extends State<Appear> with SingleTickerProviderStateMixin {
  late final _c = cocoController(this)..forward();
  late final _t = CurvedAnimation(parent: _c, curve: CocoMotion.curve);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _fadeRise(_t, widget.child);
}

Widget _fadeRise(Animation<double> t, Widget child) => FadeTransition(
      opacity: t,
      child: SlideTransition(position: Tween(begin: const Offset(0, 0.012), end: Offset.zero).animate(t), child: child),
    );

/// Cross-fades to a new child when [switchKey] changes (tabs, sign-in to the app): the old one fades
/// out while the new one fades in and rises a little.
class SmoothSwitcher extends StatefulWidget {
  const SmoothSwitcher({super.key, required this.switchKey, required this.child});
  final Object switchKey;
  final Widget child;

  @override
  State<SmoothSwitcher> createState() => _SmoothSwitcherState();
}

class _SmoothSwitcherState extends State<SmoothSwitcher> with SingleTickerProviderStateMixin {
  late final _c = cocoController(this)
    ..value = 1
    ..addStatusListener((s) {
      if (s == AnimationStatus.completed && _old != null) setState(() => _old = null);
    });
  // One after the other, never both at once (owner, 2026-12-04: texts crossing mid-fade): the old
  // view is gone in the first third, the new one comes in over the rest.
  late final _in = CurvedAnimation(parent: _c, curve: const Interval(0.35, 1, curve: CocoMotion.curve));
  late final _out = CurvedAnimation(parent: ReverseAnimation(_c), curve: const Interval(0.65, 1, curve: Curves.easeIn));
  Widget? _old;

  @override
  void didUpdateWidget(SmoothSwitcher old) {
    super.didUpdateWidget(old);
    if (old.switchKey != widget.switchKey) {
      _old = KeyedSubtree(key: ValueKey(old.switchKey), child: old.child);
      _c.forward(from: 0);
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Stack(fit: StackFit.expand, children: [
        if (_old != null) IgnorePointer(child: FadeTransition(opacity: _out, child: _old)),
        _fadeRise(_in, KeyedSubtree(key: ValueKey(widget.switchKey), child: widget.child)),
      ]);
}
