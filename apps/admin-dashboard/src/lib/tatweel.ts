// Tatweel (kashida) on every Arabic text of the screen (owner, 2026-12-03: "every static text,
// everywhere, no exception"): a fixed rule, never written by hand. Browsers cannot stretch Arabic
// letters by themselves (no `text-justify: kashida`), so this adds a tatweel (U+0640) after the last
// letter that joins the next one, once per word and near its end (owner, 2026-12-03: less tatweel,
// at the end of words only): كوكو -> كوكـو, تسجيل الدخول -> تسجيـل الدخـول.
//
// The rule, per Arabic word of at least 3 letters with no diacritics and no tatweel yet:
//  - a tatweel goes only between two letters that really connect: the first must join the letter
//    after it (not ا د ذ ر ز و ة ء ى أ إ آ ؤ), and never inside the lam-alef ligature;
//  - the last such place in the word gets the one tatweel.
// What the user types (inputs, text areas, editable areas) is never changed; their placeholders are.
// An element marked `data-no-tatweel` keeps its text as written.
// The same file lives in apps/admin-dashboard, apps/storefront and apps/landing-site; change all
// three together (koko Pay has the same rule in lib/text/tatweel.dart).

const TATWEEL = 'ـ';
// How many tatweel marks each word gets: one, a small touch (owner, 2026-12-04).
const STRETCH = 1;
// Letters that connect to the letter after them.
const JOINS_NEXT = new Set([...'بتثجحخسشصضطظعغفقكلمنهيئ']);
const ARABIC_RUN = /[ء-يـً-ٟ]+/g;
const DIACRITIC = /[ً-ٟ]/;
const LAM_ALEF = new Set([...'اأإآ']);
const SKIP = '[data-no-tatweel], script, style, textarea, [contenteditable="true"], code, pre';
const MIN_LETTERS = 3;

/** The word with one tatweel at its last joining place, or the word itself when it does not qualify. */
export function stretchWord(word: string): string {
  const letters = [...word];
  if (letters.length < MIN_LETTERS || word.includes(TATWEEL) || DIACRITIC.test(word)) return word;
  for (let i = letters.length - 2; i >= 0; i--) {
    if (!JOINS_NEXT.has(letters[i])) continue;
    if (letters[i] === 'ل' && LAM_ALEF.has(letters[i + 1])) continue;
    return letters.slice(0, i + 1).join('') + TATWEEL.repeat(STRETCH) + letters.slice(i + 1).join('');
  }
  return word;
}

/** Every Arabic word of the text stretched by the rule above. */
export function stretchText(text: string): string {
  return text.replace(ARABIC_RUN, stretchWord);
}

function skipped(el: Element | null): boolean {
  return !el || !!el.closest(SKIP);
}

function stretchPlaceholder(el: Element) {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || el.closest('[data-no-tatweel]')) return;
  const p = el.getAttribute('placeholder');
  if (!p) return;
  const next = stretchText(p);
  if (next !== p) el.setAttribute('placeholder', next);
}

function stretchNode(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.nodeValue ?? '';
    if (!text || skipped(node.parentElement)) return;
    const next = stretchText(text);
    if (next !== text) node.nodeValue = next;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  stretchPlaceholder(el);
  el.querySelectorAll('input[placeholder], textarea[placeholder]').forEach(stretchPlaceholder);
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) stretchNode(n);
}

/** Starts the tatweel rule on the whole page and on everything that changes later. Call once. */
export function startTatweel() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  stretchNode(document.body);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') stretchNode(r.target);
      else if (r.type === 'attributes') stretchPlaceholder(r.target as Element);
      else r.addedNodes.forEach(stretchNode);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder'] });
}
