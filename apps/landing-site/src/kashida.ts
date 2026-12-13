// Tatweel on the intro site's section titles and their descriptions only (owner, 2026-12-13: an exception to the no-tatweel rule; this is
// the one file tools/copy-rules.mjs lets hold the character). Stretches the longest word of a title once, between
// two letters that join, nearest its end.

const TATWEEL = 'ـــــ';
// Letters that never join the letter after them, so no tatweel may follow them.
const NO_JOIN_AFTER = new Set('اأإآدذرزوؤةىء');
const ARABIC_LETTER = /[ء-ي]/;

export function kashida(title: string): string {
  const words = title.split(' ');
  let best = -1;
  words.forEach((w, i) => {
    if (best < 0 || w.length > words[best].length) best = i;
  });
  if (best < 0) return title;
  const w = words[best];
  for (let i = w.length - 2; i >= 1; i--) {
    if (ARABIC_LETTER.test(w[i]) && ARABIC_LETTER.test(w[i + 1]) && !NO_JOIN_AFTER.has(w[i])) {
      words[best] = w.slice(0, i + 1) + TATWEEL + w.slice(i + 1);
      return words.join(' ');
    }
  }
  return title;
}
