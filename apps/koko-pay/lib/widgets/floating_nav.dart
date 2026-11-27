import 'dart:ui' show lerpDouble;

import 'package:flutter/material.dart';

import '../text/tatweel.dart';
import '../theme/koko_theme.dart';
import 'appear.dart';

/// The bottom navigation: a solid brand green bar floating above the content, without a border
/// and with a soft shadow (owner, 2026-11-26). Each tab takes an equal share of the bar; a white
/// block fills the selected tab's whole share and slides to the tapped tab.

class NavItem {
  const NavItem(this.icon, this.label);
  final IconData icon;
  final String label;
}

class FloatingNav extends StatefulWidget {
  const FloatingNav({super.key, required this.items, required this.index, required this.onTap});
  final List<NavItem> items;
  final int index;
  final ValueChanged<int> onTap;

  @override
  State<FloatingNav> createState() => _FloatingNavState();
}

class _FloatingNavState extends State<FloatingNav> with SingleTickerProviderStateMixin {
  late final _c = kokoController(this, KokoMotion.base)..value = 1;
  late final _t = CurvedAnimation(parent: _c, curve: KokoMotion.curve);
  late double _from = widget.index.toDouble();

  @override
  void didUpdateWidget(FloatingNav old) {
    super.didUpdateWidget(old);
    if (old.index != widget.index) {
      _from = lerpDouble(_from, old.index.toDouble(), _t.value)!;
      _c.forward(from: 0);
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final items = widget.items;
    return SafeArea(
      top: false,
      minimum: const EdgeInsets.fromLTRB(14, 0, 14, 12),
      child: Container(
        height: 60,
        padding: const EdgeInsets.all(5),
        decoration: BoxDecoration(
          color: KokoColors.brand,
          borderRadius: BorderRadius.circular(KokoRadius.surface),
          boxShadow: const [BoxShadow(color: Color(0x2E17212F), blurRadius: 16, offset: Offset(0, 6))],
        ),
        child: LayoutBuilder(builder: (context, box) {
          final slot = box.maxWidth / items.length;
          return AnimatedBuilder(
            animation: _t,
            builder: (context, _) {
              final at = lerpDouble(_from, widget.index.toDouble(), _t.value)!;
              return Stack(children: [
                PositionedDirectional(
                  start: slot * at + 2,
                  top: 0,
                  bottom: 0,
                  width: slot - 4,
                  child: Container(
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(KokoRadius.surface - 5)),
                  ),
                ),
                Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  for (var i = 0; i < items.length; i++) Expanded(child: _tab(i, (1 - (at - i).abs()).clamp(0.0, 1.0))),
                ]),
              ]);
            },
          );
        }),
      ),
    );
  }

  /// One tab; [on] is how much the white block covers it (0 to 1), which blends its colors.
  Widget _tab(int i, double on) {
    final color = Color.lerp(Colors.white, KokoColors.text, on)!;
    return Semantics(
      button: true,
      selected: i == widget.index,
      label: widget.items[i].label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => widget.onTap(i),
        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          Icon(widget.items[i].icon, size: 19, color: color),
          const SizedBox(height: 2),
          KText(widget.items[i].label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w400, color: color)),
        ]),
      ),
    );
  }
}
