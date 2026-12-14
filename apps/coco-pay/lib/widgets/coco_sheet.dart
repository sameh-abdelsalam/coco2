import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../theme/coco_theme.dart';
import 'appear.dart';
import 'dots_spinner.dart';

/// The app's one floating window: a white sheet that slides up from the bottom over a dimmed screen
/// (the owner's reference, 2026-11-26). It always shows whole: it takes the height its content
/// needs on any phone, scrolls only when the screen is too short, and keeps clear of the system bar.
/// Every result, confirmation and progress step uses it; never a dialog, snackbar or alert.

enum SheetTone { progress, success, error, info }

class CocoSheet extends StatelessWidget {
  const CocoSheet({super.key, required this.tone, required this.title, this.message, this.action, this.onAction, this.secondary, this.onSecondary, this.icon, this.body});
  final SheetTone tone;
  final String title;
  final String? message;
  final String? action;
  final VoidCallback? onAction;
  final String? secondary;
  final VoidCallback? onSecondary;
  final IconData? icon;

  /// Extra content under the message (a list of choices), shown full width.
  final Widget? body;

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.viewPaddingOf(context).bottom;
    final danger = tone == SheetTone.error;
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(22, 12, 22, 22 + bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Center(
          child: Container(width: 44, height: 5, decoration: BoxDecoration(color: CocoColors.border, borderRadius: BorderRadius.circular(CocoRadius.badge))),
        ),
        const SizedBox(height: 28),
        Center(child: _Badge(tone: tone, icon: icon)),
        const SizedBox(height: 22),
        Text(title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w400, color: CocoColors.text)),
        if (message != null) ...[
          const SizedBox(height: 8),
          Text(message!, textAlign: TextAlign.center, style: const TextStyle(fontSize: 15, color: CocoColors.text2, height: 1.7)),
        ],
        if (body != null) ...[const SizedBox(height: 18), body!],
        if (action != null) ...[
          const SizedBox(height: 28),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: danger ? CocoColors.danger : CocoColors.brand, minimumSize: const Size.fromHeight(54)),
            onPressed: onAction ?? () => Navigator.of(context).pop(true),
            child: Text(action!),
          ),
        ],
        if (secondary != null) ...[
          const SizedBox(height: 10),
          OutlinedButton(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(54),
              foregroundColor: CocoColors.text,
              side: const BorderSide(color: CocoColors.border),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(CocoRadius.control)),
              textStyle: const TextStyle(fontFamily: cocoFont, fontFamilyFallback: cocoFontFallback, fontSize: 16, fontWeight: FontWeight.w400),
            ),
            onPressed: onSecondary ?? () => Navigator.of(context).pop(false),
            child: Text(secondary!),
          ),
        ],
        if (tone == SheetTone.progress) const SizedBox(height: 18),
      ]),
    );
  }
}

/// The round icon at the top of the sheet, inside a soft ring of its own color.
class _Badge extends StatelessWidget {
  const _Badge({required this.tone, this.icon});
  final SheetTone tone;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final (solid, ic) = switch (tone) {
      SheetTone.success => (CocoColors.brand, LucideIcons.check),
      SheetTone.error => (CocoColors.danger, LucideIcons.x),
      SheetTone.info => (CocoColors.brand, LucideIcons.info),
      SheetTone.progress => (CocoColors.brand, LucideIcons.send),
    };
    return Container(
      width: 108,
      height: 108,
      decoration: BoxDecoration(color: solid.withOpacity(0.12), shape: BoxShape.circle),
      alignment: Alignment.center,
      child: Container(
        width: 80,
        height: 80,
        decoration: BoxDecoration(color: tone == SheetTone.progress ? Colors.white : solid, shape: BoxShape.circle),
        alignment: Alignment.center,
        child: tone == SheetTone.progress && icon == null ? DotsSpinner(size: 36, color: solid) : Icon(icon ?? ic, color: Colors.white, size: 38),
      ),
    );
  }
}

/// Opens a sheet. Its main button pops true, a choice in [CocoSheet.body] pops its own value. A progress sheet cannot be
/// dismissed by the user; close it with [Navigator.pop] when the work ends. Its slide keeps playing
/// when the phone's animations are turned off (see appear.dart).
/// [dismissible] false for a sheet the code closes itself after a moment (a success note):
/// a tap outside it must not close it early and leave the code popping the page under it.
Future<T?> showCocoSheet<T>(BuildContext context, CocoSheet sheet, {bool dismissible = true}) {
  final busy = sheet.tone == SheetTone.progress || !dismissible;
  final motion = AnimationController(
    vsync: Navigator.of(context),
    duration: const Duration(milliseconds: 300),
    reverseDuration: const Duration(milliseconds: 220),
    animationBehavior: AnimationBehavior.preserve,
  );
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    isDismissible: !busy,
    enableDrag: !busy,
    useSafeArea: true,
    transitionAnimationController: motion,
    // Full screen width on every device (Material caps sheets at 640 wide by default).
    constraints: const BoxConstraints(maxWidth: double.infinity),
    backgroundColor: CocoColors.surface,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(CocoRadius.surface))),
    builder: (_) => PopScope(canPop: !busy, child: sheet),
  ).whenComplete(() => Future<void>.delayed(const Duration(milliseconds: 400), motion.dispose));
}

/// One sheet whose content changes in place (for example "signing in" then "signed in"), instead
/// of closing one sheet and opening another (owner, 2026-11-26). Set [content].value to change it;
/// the new content fades in. The user cannot dismiss it; close it with [Navigator.pop].
Future<void> showLiveSheet(BuildContext context, ValueNotifier<CocoSheet> content) {
  final motion = AnimationController(
    vsync: Navigator.of(context),
    duration: const Duration(milliseconds: 300),
    reverseDuration: const Duration(milliseconds: 220),
    animationBehavior: AnimationBehavior.preserve,
  );
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    isDismissible: false,
    enableDrag: false,
    useSafeArea: true,
    transitionAnimationController: motion,
    constraints: const BoxConstraints(maxWidth: double.infinity),
    backgroundColor: CocoColors.surface,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(CocoRadius.surface))),
    builder: (_) => PopScope(
      canPop: false,
      child: ValueListenableBuilder<CocoSheet>(
        valueListenable: content,
        builder: (_, sheet, __) => AnimatedSize(
          duration: CocoMotion.base,
          curve: CocoMotion.curve,
          child: Appear(key: ValueKey('${sheet.tone}${sheet.title}'), child: sheet),
        ),
      ),
    ),
  ).whenComplete(() => Future<void>.delayed(const Duration(milliseconds: 400), motion.dispose));
}
