// Tatweel (kashida) on every Arabic text of the screen (owner, 2026-12-03: "every static text,
// everywhere, no exception"): a fixed rule, never written by hand. Browsers cannot stretch Arabic
// letters by themselves (no `text-justify: kashida`), so this adds a tatweel (U+0640) after every
// letter that joins the next one: كوكو -> كـوكـو, تسجيل الدخول -> تـسـجـيـل الـدخـول.
//
// The rule, per Arabic word of at least 3 letters with no diacritics and no tatweel yet:
//  - a tatweel goes only between two letters that really connect: the first must join the letter
//    after it (not ا د ذ ر ز و ة ء ى أ إ آ ؤ), and never inside the lam-alef ligature;
//  - every such place in the word gets one.
// What the user types (inputs, text areas, editable areas) is never changed; their placeholders are.
// An element marked `data-no-tatweel` keeps its text as written.
// The same file lives in apps/admin-dashboard, apps/storefront and apps/landing-site; change all
// three together (koko Pay has the same rule in lib/text/tatweel.dart).

const TATWEEL = 'ـ';
// Letters that connect to the letter after them.
const JOINS_NEXT = new Set([...'بتثجحخسشصضطظعغفقكلمنهيئ']);
const ARABIC_RUN = /[ء-يـً-ٟ]+/g;
const DIACRITIC = /[ً-ٟ]/;
const LAM_ALEF = new Set([...'اأإآ']);
const SKIP = '[data-no-tatweel], script, style, textarea, [contenteditable="true"], code, pre';
const MIN_LETTERS = 3;

/** The word with a tatweel at every joining place, or the word itself when it does not qualify. */
export function stretchWord(word: string): string {
  const letters = [...word];
  if (letters.length < MIN_LETTERS || word.includes(TATWEEL) || DIACRITIC.test(word)) return word;
  let out = '';
  for (let i = 0; i < letters.length; i++) {
    out += letters[i];
    const next = letters[i + 1];
    if (next === undefined || !JOINS_NEXT.has(letters[i])) continue;
    if (letters[i] === 'ل' && LAM_ALEF.has(next)) continue;
    out += TATWEEL;
  }
  return out;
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
