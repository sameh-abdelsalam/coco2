/** "منتج واحد", "منتجان", "5 منتجات", "11 منتجًا", "100 منتج". */
export function countProducts(n: number): string {
  if (n === 0) return 'لا توجد منتجات';
  if (n === 1) return 'منتج واحد';
  if (n === 2) return 'منتجان';
  const rest = n % 100;
  if (rest >= 3 && rest <= 10) return `${n} منتجات`;
  return `${n} ${rest >= 11 ? 'منتجًا' : 'منتج'}`;
}
