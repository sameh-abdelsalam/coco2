/**
 * Global decorative tatweel (kashida) system.
 *
 * Inserts one "ـ" between Arabic letters that join, in all static UI text,
 * e.g. "إدارة الطلبات" -> "إدارة الطـلـبـات".
 *
 * Skipped automatically: tables, form fields, code, contenteditable areas,
 * and anything inside an element with the `data-no-tatweel` attribute
 * (use it for customer names, addresses or other user data outside tables).
 * An element with `data-tatweel="N"` (for example the platform name) gets N tatweel per joint.
 * Inside a table, an element with `data-tatweel` opts its static text in (status bars in table
 * accordions); data, inputs and `data-no-tatweel` inside it stay untouched.
 */

const TATWEEL = 'ـ'

// Letters that do not connect to the following letter.
const NON_JOINING = new Set('اأإآءؤدذرزوة'.split(''))
const ARABIC_LETTER = /[ء-غف-ي]/
const DIACRITICS = /[ً-ٰٟ]/

function stretchWord(word: string, count = 1): string {
  // Leave words with diacritics or existing tatweel untouched.
  if (word.includes(TATWEEL) || DIACRITICS.test(word)) return word
  const letters = [...word]
  if (letters.length < 3) return word
  // Do not stretch the definite article "ال".
  const start = word.startsWith('ال') ? 2 : 0
  let out = letters.slice(0, start).join('')
  for (let i = start; i < letters.length; i++) {
    const c = letters[i]
    const next = letters[i + 1]
    out += c
    if (
      next &&
      ARABIC_LETTER.test(c) &&
      ARABIC_LETTER.test(next) &&
      !NON_JOINING.has(c) &&
      // Keep the lam-alef ligature intact.
      !(c === 'ل' && 'اأإآ'.includes(next))
    ) {
      out += TATWEEL.repeat(count)
    }
  }
  return out
}

export function applyTatweel(text: string, count = 1): string {
  return text.replace(/[ء-ي]+/g, (word) => stretchWord(word, count))
}

const SKIP_SELECTOR =
  'table, [role="table"], [role="grid"], input, textarea, select, option, code, pre, script, style, [contenteditable="true"], [data-no-tatweel]'

const processed = new WeakMap<Text, string>()

/** Skipped, unless the nearest skip reason is a container (a table) around an opted-in element. */
function isSkipped(el: Element) {
  const skip = el.closest(SKIP_SELECTOR)
  if (!skip) return false
  const optIn = el.closest('[data-tatweel]')
  return !(optIn && optIn !== skip && skip.contains(optIn))
}

function processTextNode(node: Text) {
  const value = node.nodeValue
  if (!value || processed.get(node) === value) return
  const parent = node.parentElement
  if (!parent || isSkipped(parent)) return
  const strength = Number(parent.closest('[data-tatweel]')?.getAttribute('data-tatweel')) || 1
  const next = applyTatweel(value, strength)
  processed.set(node, next)
  if (next !== value) node.nodeValue = next
}

function processTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    processTextNode(root as Text)
    return
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return
  // A skipped subtree can still hold opted-in parts, so each text node decides for itself.
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) processTextNode(n as Text)
}

/** Starts the tatweel system on a root element. Returns a stop function. */
export function startTatweel(root: HTMLElement = document.body): () => void {
  processTree(root)
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'characterData') processTree(m.target)
      else m.addedNodes.forEach(processTree)
    }
  })
  observer.observe(root, { childList: true, subtree: true, characterData: true })
  return () => observer.disconnect()
}
