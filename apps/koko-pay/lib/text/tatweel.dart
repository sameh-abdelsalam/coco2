import 'package:flutter/widgets.dart';

/// Static UI text. Decorative tatweel was removed everywhere at the owner's request (2026-11-27);
/// the old stretching code is in backups/2026-11-27-tatweel/tatweel.dart. [tatweel] and [KText]
/// keep their names and parameters so the screens did not need to change; they show the text as is.

/// Returns [text] unchanged ([count] is kept for the existing calls).
String tatweel(String text, [int count = 1]) => text;

/// Text for static UI copy.
class KText extends StatelessWidget {
  const KText(this.text, {super.key, this.style, this.textAlign, this.strength = 1});
  final String text;
  final TextStyle? style;
  final TextAlign? textAlign;
  final int strength;

  @override
  Widget build(BuildContext context) => Text(text, style: style, textAlign: textAlign);
}
