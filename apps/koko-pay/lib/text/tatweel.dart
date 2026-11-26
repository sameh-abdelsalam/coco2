import 'package:flutter/widgets.dart';

/// Decorative tatweel (ـ) on static Arabic UI text, based on the dashboard's
/// src/lib/tatweel.ts but lighter: one tatweel per word of three letters or more,
/// skipping "ال", non-joining letters and words that already have tatweel or diacritics. Never
/// type ـ by hand, and never apply it to user data (names, emails, numbers) or inputs.

const _tatweel = 'ـ';
const _nonJoining = 'اأإآءؤدذرزوة';
final _arabicLetter = RegExp(r'[ء-غف-ي]');
final _diacritics = RegExp(r'[ً-ٰٟ]');
final _word = RegExp(r'[ء-ي]+');

/// One tatweel per word (the owner wants it light in the app, 2026-11-26), at the joint closest to
/// the middle of the word.
String _stretch(String word, int count) {
  if (word.contains(_tatweel) || _diacritics.hasMatch(word)) return word;
  final letters = word.runes.map(String.fromCharCode).toList();
  if (letters.length < 3) return word;
  final start = word.startsWith('ال') ? 2 : 0;
  final joints = <int>[
    for (var i = start; i < letters.length - 1; i++)
      if (_arabicLetter.hasMatch(letters[i]) &&
          _arabicLetter.hasMatch(letters[i + 1]) &&
          !_nonJoining.contains(letters[i]) &&
          !(letters[i] == 'ل' && 'اأإآ'.contains(letters[i + 1])))
        i,
  ];
  if (joints.isEmpty) return word;
  final middle = (letters.length - 1) / 2;
  final at = joints.reduce((a, b) => (a - middle).abs() <= (b - middle).abs() ? a : b);
  return letters.take(at + 1).join() + _tatweel * count + letters.skip(at + 1).join();
}

/// Stretches every Arabic word of [text].
String tatweel(String text, [int count = 1]) => text.replaceAllMapped(_word, (m) => _stretch(m[0]!, count));

/// Text for static UI copy, with tatweel. Use plain [Text] for user data.
class KText extends StatelessWidget {
  const KText(this.text, {super.key, this.style, this.textAlign, this.strength = 1});
  final String text;
  final TextStyle? style;
  final TextAlign? textAlign;
  final int strength;

  @override
  Widget build(BuildContext context) => Text(tatweel(text, strength), style: style, textAlign: textAlign);
}
