/** One, two, three to ten, eleven and more: the four shapes a counted Arabic word takes. */
const WORDS = {
  hour: ['ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة'],
  day: ['يوم واحد', 'يومان', 'أيام', 'يومًا'],
  order: ['طلب واحد', 'طلبان', 'طلبات', 'طلبًا'],
} as const;

/** "ساعتان", "6 ساعات", "24 ساعة"; `genitive` after a preposition: "بعد ساعتين". */
export function countWords(n: number, word: keyof typeof WORDS, genitive = false) {
  const [one, two, few, many] = WORDS[word];
  if (n === 1) return one;
  if (n === 2) return genitive ? two.replace(/ان$/, 'ين') : two;
  const rest = n % 100;
  if (rest >= 3 && rest <= 10) return `${n} ${few}`;
  // Hundreds and zero take the plain singular: "100 طلب", "0 طلب".
  return `${n} ${Number.isInteger(n) && rest >= 11 ? many : many.replace('ًا', '')}`;
}
