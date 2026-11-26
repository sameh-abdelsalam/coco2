import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Dots on a circle lighting up in turn: the one loading indicator of the platform (the dashboard's
/// DotsSpinner). Never a spinning icon.
class DotsSpinner extends StatefulWidget {
  const DotsSpinner({super.key, this.size = 20, this.color = Colors.white});
  final double size;
  final Color color;

  @override
  State<DotsSpinner> createState() => _DotsSpinnerState();
}

class _DotsSpinnerState extends State<DotsSpinner> with SingleTickerProviderStateMixin {
  static const _dots = 8;
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 960), animationBehavior: AnimationBehavior.preserve)..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final r = widget.size / 2;
    final dot = widget.size / 6;
    return SizedBox.square(
      dimension: widget.size,
      child: AnimatedBuilder(
        animation: _c,
        builder: (_, __) => Stack(children: [
          for (var i = 0; i < _dots; i++)
            Positioned(
              left: r + (r - dot / 2) * math.cos(2 * math.pi * i / _dots) - dot / 2,
              top: r + (r - dot / 2) * math.sin(2 * math.pi * i / _dots) - dot / 2,
              child: Opacity(
                opacity: 0.25 + 0.75 * ((1 - ((_c.value * _dots - i) % _dots) / _dots)).clamp(0.0, 1.0),
                child: Container(width: dot, height: dot, decoration: BoxDecoration(color: widget.color, shape: BoxShape.circle)),
              ),
            ),
        ]),
      ),
    );
  }
}
