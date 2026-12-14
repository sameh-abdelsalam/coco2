import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// The platform's colors, radii and font (CLAUDE.md section 3), so the app looks like the dashboard.
abstract final class CocoColors {
  static const page = Color(0xFFE9EDF2);
  static const surface = Color(0xFFFFFFFF);
  static const surface2 = Color(0xFFF1F4F7);
  static const border = Color(0xFFC5CED9);
  static const borderStrong = Color(0xFFAAB6C5);
  static const text = Color(0xFF17212F);
  static const text2 = Color(0xFF526174);
  static const muted = Color(0xFF68778A);
  static const brand = Color(0xFF00A844);
  static const brandHover = Color(0xFF008F3A);
  static const brandLight = Color(0xFFE5F5EB);
  static const brandLightText = Color(0xFF007E33);
  static const danger = Color(0xFFE11D48);
}

/// Radius tokens, same names and values as the RADIUS SYSTEM in the dashboard's index.css.
/// Every corner 7 like the dashboard (owner, 2026-12-14).
abstract final class CocoRadius {
  static const surface = 7.0;
  static const container = 7.0;
  static const control = 7.0;
  static const icon = 7.0;
  static const badge = 7.0;
}

/// Motion tokens (the dashboard's MOTION SYSTEM): only opacity and transform move.
abstract final class CocoMotion {
  static const fast = Duration(milliseconds: 160);
  static const base = Duration(milliseconds: 240);
  static const slow = Duration(milliseconds: 320);
  static const curve = Curves.easeOutCubic;
}

/// CoCo Orders' one font (owner, 2026-12-03): Thmanyah Sans, Arabic, Latin letters and digits, weights 300 to 900.
const cocoFont = 'Thmanyah Sans';
const cocoFontFallback = <String>[];

ThemeData cocoTheme() {
  final control = BorderRadius.circular(CocoRadius.control);
  OutlineInputBorder outline(Color c, [double w = 1]) =>
      OutlineInputBorder(borderRadius: control, borderSide: BorderSide(color: c, width: w));
  return ThemeData(
    useMaterial3: true,
    fontFamily: cocoFont,
    fontFamilyFallback: cocoFontFallback,
    scaffoldBackgroundColor: CocoColors.page,
    colorScheme: ColorScheme.fromSeed(
      seedColor: CocoColors.brand,
      primary: CocoColors.brand,
      surface: CocoColors.surface,
      onSurface: CocoColors.text,
      error: CocoColors.danger,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: CocoColors.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      hintStyle: const TextStyle(color: CocoColors.muted, fontSize: 14),
      errorStyle: const TextStyle(color: CocoColors.danger, fontSize: 12),
      border: outline(CocoColors.border),
      enabledBorder: outline(CocoColors.border),
      focusedBorder: outline(CocoColors.brand, 1.5),
      errorBorder: outline(CocoColors.danger),
      focusedErrorBorder: outline(CocoColors.danger, 1.5),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: CocoColors.brand,
        foregroundColor: Colors.white,
        disabledBackgroundColor: CocoColors.brand.withOpacity(0.6),
        disabledForegroundColor: Colors.white,
        minimumSize: const Size.fromHeight(50),
        shape: RoundedRectangleBorder(borderRadius: control),
        textStyle: const TextStyle(fontFamily: cocoFont, fontFamilyFallback: cocoFontFallback, fontSize: 16, fontWeight: FontWeight.w400),
      ),
    ),
    appBarTheme: const AppBarTheme(systemOverlayStyle: SystemUiOverlayStyle(statusBarColor: Colors.transparent, statusBarIconBrightness: Brightness.dark)),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: CocoColors.surface,
      modalBarrierColor: Color(0x8017212F),
      showDragHandle: false,
    ),
  );
}

/// A white card with the platform border, like the dashboard's surfaces.
class CocoCard extends StatelessWidget {
  const CocoCard({super.key, required this.child, this.padding = const EdgeInsets.all(18)});
  final Widget child;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) => Container(
        padding: padding,
        decoration: BoxDecoration(
          color: CocoColors.surface,
          borderRadius: BorderRadius.circular(CocoRadius.surface),
          border: Border.all(color: CocoColors.border),
        ),
        child: child,
      );
}
