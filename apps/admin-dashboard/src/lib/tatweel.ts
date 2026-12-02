// Tatweel (kashida) for headings and buttons (owner, 2026-12-02): a fixed rule, never by hand.
// Browsers cannot stretch Arabic letters by themselves (no `text-justify: kashida`), so this adds
// one tatweel (U+0640) inside each long Arabic word of a heading or a button, at the same place
// every time. Everything else in the app (paragraphs, tables, forms, numbers) is left as written.
//
// The rule, per Arabic word of at least 4 letters with no diacritics and no tatweel yet:
//  - a tatweel goes only between two letters that really connect: the first must join the letter
//    after it (not ا د ذ ر ز و ة ء ى أ إ آ ؤ), and never inside the lam-alef ligature;
//  - of the places that qualify, the one nearest the middle of the word wins (the earlier on a tie);
//  - one tatweel per word.
// The same file lives in apps/admin-dashboard, apps/storefront and apps/landing-site; change all
// three together.

const TATWEEL = 'ـ';
// Letters that connect to the letter after them.
const JOINS_NEXT = new Set([...'بتثجحخسشصضطظعغفقكلمنهيئ']);
const ARABIC_RUN = /[ء-يـً-ٟ]+/g;
const DIACRITIC = /[ً-ٟ]/;
const LAM_ALEF = new Set([...'اأإآ']);
const TARGETS = 'h1, h2, h3, h4, h5, h6, button, [role="button"], [data-tatweel]';
const SKIP = '[data-no-tatweel], script, style, textarea, [contenteditable="true"]';
const MIN_LETTERS = 4;

/** The word with one tatweel at its fixed place, or the word itself when it does not qualify. */
export function stretchWord(word: string): string {
  const letters = [...word];
  if (letters.length < MIN_LETTERS || word.includes(TATWEEL) || DIACRITIC.test(word)) return word;
  const middle = (letters.length - 2) / 2;
  let best = -1;
  for (let i = 0; i < letters.length - 1; i++) {
    if (!JOINS_NEXT.has(letters[i])) continue;
    if (letters[i] === 'ل' && LAM_ALEF.has(letters[i + 1])) continue;
    if (best === -1 || Math.abs(i - middle) < Math.abs(best - middle)) best = i;
  }
  if (best === -1) return word;
  return letters.slice(0, best + 1).join('') + TATWEEL + letters.slice(best + 1).join('');
}

/** Every Arabic word of the text stretched by the rule above. */
export function stretchText(text: string): string {
  return text.replace(ARABIC_RUN, stretchWord);
}

function inTarget(node: Node): boolean {
  const el = node.parentElement;
  return !!el && !!el.closest(TARGETS) && !el.closest(SKIP);
}

function stretchNode(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.nodeValue ?? '';
    if (!text || !inTarget(node)) return;
    const next = stretchText(text);
    if (next !== text) node.nodeValue = next;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) stretchNode(n);
}

/** Starts the tatweel rule on the whole page and on everything that changes later. Call once. */
export function startTatweel() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  stretchNode(document.body);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') stretchNode(r.target);
      else r.addedNodes.forEach(stretchNode);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
