import type { ImportRow, ImportSpec } from '@/components/common/ImportDialog';
import { cellNumber } from '@/lib/csv';
import { latinDigits } from '@/lib/csv';
import { cleanGovernorate, cleanMoney, cleanPhone } from '@/lib/sheets/clean';
import { GOVERNORATES } from '@/lib/order-catalog';
import { servingShippingApp, shippingQuote } from '@/lib/order-flow/payment-options';
import { sourceFields } from '@/lib/order-sources';
import { productsStore } from '@/lib/products-store';
import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { createOrder } from '@/lib/api/orders-api';
import { errorMessage } from '@/lib/api/client';
import type { FullOrder, OrderItem } from '@/types';

/** An order read from the file, with what the merchant typed in it that the server must keep. */
interface ImportedOrder {
  order: FullOrder;
  /** The file gave piece prices (the server still checks every product exists). */
  itemPricesManual: boolean;
  /** The file gave the shipping price. */
  shippingManual: boolean;
}

/**
 * Importing orders from CSV (owner, 2026-11-28), for orders taken outside the store (a page's
 * messages, a sheet). One line per product: lines with the same "رقم الطلب في الملف" make one
 * order; without it every line is its own order. Every order is cash on delivery with the default
 * shipping method, and goes through the same server checks as the create-order page; the server
 * prices it (a piece or shipping price typed in the file is kept as the merchant's).
 */

const H = {
  name: 'اسم العميل',
  phone: 'الموبايل',
  governorate: 'المحافظة',
  area: 'المنطقة',
  address: 'العنوان',
  product: 'المنتج',
  variant: 'المتغير',
  quantity: 'الكمية',
  price: 'سعر القطعة',
  shipping: 'سعر الشحن',
  notes: 'ملاحظات',
  ref: 'رقم الطلب في الملف',
};

const GOV_NAMES = new Set(GOVERNORATES.map((g) => g.name));

/** A number cell with Arabic digits and the Arabic decimal and thousands marks read as English ones. */
const numberCell = (v: string | undefined) =>
  latinDigits((v ?? '').trim())
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');

function read(records: Record<string, string>[]): ImportRow<ImportedOrder>[] {
  const products = productsStore.getAll();
  const groups = new Map<string, { line: number; r: Record<string, string> }[]>();
  records.forEach((r, i) => {
    const ref = (r[H.ref] ?? '').trim();
    const key = ref ? `ref:${ref}` : `line:${i}`;
    groups.set(key, [...(groups.get(key) ?? []), { line: i + 2, r }]);
  });

  const out: ImportRow<ImportedOrder>[] = [];
  for (const lines of groups.values()) {
    const { line, r } = lines[0];
    const name = (r[H.name] ?? '').trim();
    const phone = cleanPhone(r[H.phone] ?? '') ?? (r[H.phone] ?? '').replace(/\s/g, '');
    const governorate = cleanGovernorate(r[H.governorate] ?? '') ?? (r[H.governorate] ?? '').trim();
    const area = (r[H.area] ?? '').trim() || undefined;
    const label = name || phone || 'بدون اسم';
    const problems: string[] = [];
    const carrier = GOV_NAMES.has(governorate) ? servingShippingApp(governorate) : undefined;
    if (GOV_NAMES.has(governorate) && !carrier) problems.push('لا توجد جهة شحن مفعّلة تشحن إلى هذه المحافظة.');
    if (!name) problems.push('اكتب اسم العميل.');
    if (!isEgyptMobile(phone)) problems.push(PHONE_ERROR.split('\n')[0]);
    if (!GOV_NAMES.has(governorate)) problems.push('المحافظة غير معروفة.');
    if (!(r[H.address] ?? '').trim()) problems.push('اكتب العنوان.');

    const items: OrderItem[] = [];
    let typedPrice = false;
    for (const l of lines) {
      const pname = (l.r[H.product] ?? '').trim();
      const product = products.find((p) => p.name.trim() === pname);
      if (!product) {
        problems.push(`المنتج «${pname || 'بدون اسم'}» غير موجود في المنتجات (سطر ${l.line}).`);
        continue;
      }
      const vname = (l.r[H.variant] ?? '').trim();
      const variant = product.hasVariants ? product.variants.find((v) => v.name === vname) : product.variants[0];
      if (!variant) {
        problems.push(`اكتب متغيرًا موجودًا للمنتج «${pname}» (سطر ${l.line}).`);
        continue;
      }
      const qtyCell = numberCell(l.r[H.quantity]);
      const priceCell = numberCell(l.r[H.price]);
      const qty = qtyCell === '' ? 1 : cellNumber(qtyCell);
      const price = priceCell === '' ? variant.price : (cleanMoney(priceCell) ?? NaN);
      if (priceCell !== '') typedPrice = true;
      if (!(qty >= 1) || !Number.isInteger(qty)) problems.push(`الكمية غير صحيحة (سطر ${l.line}).`);
      if (!(price >= 0)) problems.push(`سعر القطعة غير صحيح (سطر ${l.line}).`);
      items.push({
        name: product.name,
        variant: product.hasVariants ? variant.name : undefined,
        quantity: qty,
        unitPrice: price,
        image: variant.image ?? product.image,
      } as OrderItem);
    }

    const productsTotal = items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
    const typed = cleanMoney(numberCell(r[H.shipping])) ?? NaN;
    const quote = carrier ? shippingQuote(carrier.id, governorate, productsTotal, true, area) : undefined;
    const shippingFee = Number.isFinite(typed) ? typed : quote && !quote.missing ? quote.price : NaN;
    if (!(shippingFee >= 0)) problems.push('اكتب سعر الشحن: لا يوجد سعر لهذه المحافظة في إدارة الشحن.');

    if (problems.length) {
      out.push({ line, label, error: problems.join(' ') });
      continue;
    }
    out.push({
      line,
      label: `${label} - ${items.length} ${items.length === 1 ? 'منتج' : 'منتجات'}`,
      value: {
        itemPricesManual: typedPrice,
        shippingManual: Number.isFinite(typed),
        order: {
          ...sourceFields('direct'),
          customerName: name,
          customerPhone: phone,
          customerGovernorate: governorate,
          customerArea: area,
          customerAddress: (r[H.address] ?? '').trim(),
          customerHasWhatsApp: true,
          items,
          notes: (r[H.notes] ?? '').trim() || undefined,
          shippingFee,
          carrier: carrier!.id,
          paymentPlan: 'cod',
          paymentMethod: 'cod',
        } as FullOrder,
      },
    });
  }
  return out.sort((a, b) => a.line - b.line);
}

export const ORDER_IMPORT: ImportSpec<ImportedOrder> = {
  synonyms: {
    [H.name]: ['الاسم', 'اسم المستلم', 'العميل', 'customer', 'customer name', 'name', 'receiver', 'consignee'],
    [H.phone]: ['الهاتف', 'التليفون', 'رقم الهاتف', 'موبايل', 'phone', 'mobile', 'tel', 'رقم العميل'],
    [H.governorate]: ['المحافظه', 'المدينة', 'governorate', 'city', 'state'],
    [H.area]: ['الحي', 'المركز', 'area', 'district', 'zone'],
    [H.address]: ['العنوان بالتفصيل', 'address', 'street'],
    [H.product]: ['اسم المنتج', 'الصنف', 'product', 'item', 'sku'],
    [H.variant]: ['المقاس', 'اللون', 'variant', 'size', 'color'],
    [H.quantity]: ['العدد', 'qty', 'quantity'],
    [H.price]: ['السعر', 'price', 'unit price'],
    [H.shipping]: ['الشحن', 'shipping', 'delivery fee'],
    [H.notes]: ['ملاحظة', 'notes', 'comment'],
    [H.ref]: ['رقم الطلب', 'رقم الأوردر', 'order', 'order id', 'reference'],
  },
  title: 'استيراد الطلبات من ملف',
  hint: 'سطر لكل منتج: السطور التي لها نفس «رقم الطلب في الملف» تصبح طلبًا واحدًا، وبدونه يكون كل سطر طلبًا. كل الطلبات دفع عند الاستلام مع طريقة الشحن الأساسية، وتبدأ بتأكيد العميل كأي طلب جديد. المنتج والمتغير يُكتبان كما في صفحة المنتجات، والسعر الفارغ يأخذ سعر المنتج.',
  headers: Object.values(H),
  example: [
    ['محمد أحمد', '01012345678', 'القاهرة', '', 'مدينة نصر، شارع عباس العقاد، عمارة 5', 'قميص قطن', 'أبيض / L', '2', '', '', '', '1'],
    ['محمد أحمد', '01012345678', 'القاهرة', '', 'مدينة نصر، شارع عباس العقاد، عمارة 5', 'محفظة جلد', '', '1', '', '', '', '1'],
    ['سارة علي', '01198765432', 'الإسكندرية', '', 'سموحة، شارع فوزي معاذ', 'محفظة جلد', '', '1', '280', '70', 'الاتصال بعد الخامسة', '2'],
  ],
  templateName: 'coco-orders-template.csv',
  read,
  save: async (o) => {
    try {
      await createOrder(o.order, { startConfirmed: false, shippingManual: o.shippingManual, addCarried: false, itemPricesManual: o.itemPricesManual });
      return undefined;
    } catch (e) {
      return errorMessage(e);
    }
  },
  noun: 'order',
};
