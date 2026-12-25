/** One, two, three to ten, eleven and more: the four shapes a counted Arabic word takes. */
const WORDS = {
  minute: ['دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة'],
  hour: ['ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة'],
  day: ['يوم واحد', 'يومان', 'أيام', 'يومًا'],
  month: ['شهر واحد', 'شهران', 'شهور', 'شهرًا'],
  order: ['طلب واحد', 'طلبان', 'طلبات', 'طلبًا'],
  customer: ['عميل واحد', 'عميلان', 'عملاء', 'عميلًا'],
  product: ['منتج واحد', 'منتجان', 'منتجات', 'منتجًا'],
  variant: ['متغير واحد', 'متغيران', 'متغيرات', 'متغيرًا'],
  code: ['كود واحد', 'كودان', 'أكواد', 'كودًا'],
  piece: ['قطعة واحدة', 'قطعتان', 'قطع', 'قطعة'],
  cart: ['سلة واحدة', 'سلتان', 'سلات', 'سلة'],
  category: ['فئة واحدة', 'فئتان', 'فئات', 'فئة'],
  case: ['حالة واحدة', 'حالتان', 'حالات', 'حالة'],
  shipment: ['شحنة واحدة', 'شحنتان', 'شحنات', 'شحنة'],
  message: ['رسالة واحدة', 'رسالتان', 'رسائل', 'رسالة'],
  permission: ['صلاحية واحدة', 'صلاحيتان', 'صلاحيات', 'صلاحية'],
  waybill: ['بوليصة واحدة', 'بوليصتان', 'بوالص', 'بوليصة'],
  file: ['ملف واحد', 'ملفان', 'ملفات', 'ملفًا'],
  row: ['صف واحد', 'صفان', 'صفوف', 'صفًا'],
  link: ['رابط واحد', 'رابطان', 'روابط', 'رابطًا'],
  step: ['خطوة واحدة', 'خطوتان', 'خطوات', 'خطوة'],
  time: ['مرة واحدة', 'مرتان', 'مرات', 'مرة'],
} as const;

export type CountedWord = keyof typeof WORDS;

/** "ساعتان", "6 ساعات", "24 ساعة"; `genitive` after a preposition: "بعد ساعتين". */
export function countWords(n: number, word: CountedWord, genitive = false) {
  const [one, two, few, many] = WORDS[word];
  if (n === 1) return one;
  if (n === 2) return genitive ? two.replace(/ان$/, 'ين') : two;
  const rest = n % 100;
  if (rest >= 3 && rest <= 10) return `${n} ${few}`;
  // Hundreds and zero take the plain singular: "100 طلب", "0 طلب".
  return `${n} ${Number.isInteger(n) && rest >= 11 ? many : many.replace('ًا', '')}`;
}
