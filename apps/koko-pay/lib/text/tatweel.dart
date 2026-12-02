import 'package:flutter/widgets.dart';

/// Tatweel (kashida) on static UI text (owner, 2026-12-03: every static text, everywhere), the same
/// fixed rule as the web apps' tatweel.ts: a tatweel after every letter that joins the next one
/// (كوكو -> كـوكـو), never inside lam-alef, in Arabic words of at least 3 letters without diacritics
/// or a tatweel already. Text the user types is never changed.

const _tatweel = 'ـ';
const _joinsNext = 'بتثجحخسشصضطظعغفقكلمنهيئ';
const _lamAlef = 'اأإآ';
final _arabicRun = RegExp('[ء-يـً-ٟ]+');
final _diacritic = RegExp('[ً-ٟ]');

/// The word with a tatweel at every joining place, or the word itself when it does not qualify.
String stretchWord(String word) {
  final letters = word.runes.map(String.fromCharCode).toList();
  if (letters.length < 3 || word.contains(_tatweel) || _diacritic.hasMatch(word)) return word;
  final out = StringBuffer();
  for (var i = 0; i < letters.length; i++) {
    out.write(letters[i]);
    if (i == letters.length - 1 || !_joinsNext.contains(letters[i])) continue;
    if (letters[i] == 'ل' && _lamAlef.contains(letters[i + 1])) continue;
    out.write(_tatweel);
  }
  return out.toString();
}

/// Every Arabic word of [text] stretched by the rule ([count] is kept for the existing calls).
String tatweel(String text, [int count = 1]) => text.replaceAllMapped(_arabicRun, (m) => stretchWord(m[0]!));

/// Text for static UI copy, stretched by the rule.
class KText extends StatelessWidget {
  const KText(this.text, {super.key, this.style, this.textAlign, this.strength = 1});
  final String text;
  final TextStyle? style;
  final TextAlign? textAlign;
  final int strength;

  @override
  Widget build(BuildContext context) => Text(tatweel(text), style: style, textAlign: textAlign);
}
