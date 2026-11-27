import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// The platform's colors, radii and font (CLAUDE.md section 3), so the app looks like the dashboard.
abstract final class KokoColors {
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
abstract final class KokoRadius {
  static const surface = 22.0;
  static const container = 14.0;
  static const control = 12.0;
  static const icon = 10.0;
  static const badge = 8.0;
}

/// Motion tokens (the dashboard's MOTION SYSTEM): only opacity and transform move.
abstract final class KokoMotion {
  static const fast = Duration(milliseconds: 160);
  static const base = Duration(milliseconds: 240);
  static const slow = Duration(milliseconds: 320);
  static const curve = Curves.easeOutCubic;
}

/// koko's one font (owner, 2026-11-27): Vodafone, Arabic file first and the English file for Latin
/// letters and digits it lacks. One regular weight; nothing in the app is bold.
const kokoFont = 'Vodafone';
const kokoFontFallback = ['VodafoneEN'];

ThemeData kokoTheme() {
  final control = BorderRadius.circular(KokoRadius.control);
  OutlineInputBorder outline(Color c, [double w = 1]) =>
      OutlineInputBorder(borderRadius: control, borderSide: BorderSide(color: c, width: w));
  return ThemeData(
    useMaterial3: true,
    fontFamily: kokoFont,
    fontFamilyFallback: kokoFontFallback,
    scaffoldBackgroundColor: KokoColors.page,
    colorScheme: ColorScheme.fromSeed(
      seedColor: KokoColors.brand,
      primary: KokoColors.brand,
      surface: KokoColors.surface,
      onSurface: KokoColors.text,
      error: KokoColors.danger,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: KokoColors.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      hintStyle: const TextStyle(color: KokoColors.muted, fontSize: 14),
      errorStyle: const TextStyle(color: KokoColors.danger, fontSize: 12),
      border: outline(KokoColors.border),
      enabledBorder: outline(KokoColors.border),
      focusedBorder: outline(KokoColors.brand, 1.5),
      errorBorder: outline(KokoColors.danger),
      focusedErrorBorder: outline(KokoColors.danger, 1.5),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: KokoColors.brand,
        foregroundColor: Colors.white,
        disabledBackgroundColor: KokoColors.brand.withOpacity(0.6),
        disabledForegroundColor: Colors.white,
        minimumSize: const Size.fromHeight(50),
        shape: RoundedRectangleBorder(borderRadius: control),
        textStyle: const TextStyle(fontFamily: kokoFont, fontFamilyFallback: kokoFontFallback, fontSize: 16, fontWeight: FontWeight.w400),
      ),
    ),
    appBarTheme: const AppBarTheme(systemOverlayStyle: SystemUiOverlayStyle(statusBarColor: Colors.transparent, statusBarIconBrightness: Brightness.dark)),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: KokoColors.surface,
      modalBarrierColor: Color(0x8017212F),
      showDragHandle: false,
    ),
  );
}

/// A white card with the platform border, like the dashboard's surfaces.
class KokoCard extends StatelessWidget {
  const KokoCard({super.key, required this.child, this.padding = const EdgeInsets.all(18)});
  final Widget child;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) => Container(
        padding: padding,
        decoration: BoxDecoration(
          color: KokoColors.surface,
          borderRadius: BorderRadius.circular(KokoRadius.surface),
          border: Border.all(color: KokoColors.border),
        ),
        child: child,
      );
}
