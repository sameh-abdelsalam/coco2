import { countWords } from '@/lib/count-words';
import type { FullOrder } from '@/types';

export type PricingLine = { label: string; amount: number; sign?: '-' | '+'; note?: string };

/**
 * The lines of the order's pricing panel, which always add up to the order's total.
 *
 * The snapshot saved with the order explains the total it was priced at. A step can change the
 * total afterwards (a delivery that collects less, agreed with the customer), and an older order
 * may carry no snapshot at all, so whatever the lines do not explain is shown as one adjustment
 * line instead of leaving numbers under the total that do not add up to it.
 */
export function pricingLines(o: FullOrder): PricingLine[] {
  const products = (o.items ?? []).reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  const p = o.pricing;
  const lines: PricingLine[] = [{ label: 'قيمة المنتجات', amount: p?.products ?? products, note: countWords(o.itemsCount, 'piece') }];
  const code = p?.codeDiscount ?? o.codeDiscount ?? 0;
  if (code) lines.push({ label: 'خصم الكود', amount: code, sign: '-', note: o.discountCode });
  if (p?.prepaidDiscount) lines.push({ label: 'خصم التحويل الكامل', amount: p.prepaidDiscount, sign: '-' });
  const shipping = p?.shipping ?? o.shippingFee ?? 0;
  lines.push({ label: 'الشحن', amount: shipping, sign: '+', note: p?.freeShipping ? 'شحن مجاني' : o.customerArea || o.customerGovernorate });
  if (p?.codFee) lines.push({ label: 'رسوم الدفع عند الاستلام', amount: p.codFee, sign: '+' });
  if (p?.extraFee) lines.push({ label: 'رسوم طريقة الدفع', amount: p.extraFee, sign: '+', note: o.paymentChannel });
  const carried = p?.carried ?? o.previousDue ?? 0;
  if (carried) lines.push({ label: 'مستحق من مرتجع سابق', amount: carried, sign: '+' });

  const explained = lines.reduce((s, l) => s + (l.sign === '-' ? -l.amount : l.amount), 0);
  const rest = Math.round((o.total - explained) * 100) / 100;
  if (rest) {
    lines.push({
      label: rest > 0 ? 'تسوية بالزيادة' : 'تسوية بالنقص',
      amount: Math.abs(rest),
      sign: rest > 0 ? '+' : '-',
      note: 'فرق بين البنود وإجمالي الطلب',
    });
  }
  return lines;
}
