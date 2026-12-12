import { ordersStore } from '@/lib/orders-store';
import { productsStore } from '@/lib/products-store';
import { customersStore } from '@/lib/customers-store';
import { latinDigits } from '@/lib/csv';

/**
 * The unified numbering (owner, 2026-11-26): two letters per kind, a dash and a running number
 * per store, never "#". The API gives every number; this file only reads them, says which page
 * opens a number, and finds a record by its number for the global search.
 *
 *   OR orders   CU customers   RF/RT/EX refusal, return, exchange cases   DM damaged goods
 *   CL remittances   TR transfers   SH shipping companies   PR products   CA categories
 *   DC discount codes   AC abandoned carts   EM employees   DV CoCo Pay phones
 */

export const NUMBER_KINDS: Record<string, string> = {
  OR: 'طلب',
  CU: 'عميل',
  RF: 'حالة رفض',
  RT: 'حالة مرتجع',
  EX: 'حالة استبدال',
  DM: 'تالف',
  CL: 'توريد',
  TR: 'تحويل',
  SH: 'شركة شحن',
  PR: 'منتج',
  CA: 'قسم',
  DC: 'كود خصم',
  AC: 'سلة متروكة',
  EM: 'موظف',
  DV: 'هاتف CoCo Pay',
};

/** "or-10401", "OR 10401" and "#ORD-10401" all read as "OR-10401"; anything else is null. */
export function parseNumber(text: string): string | null {
  const t = latinDigits(text)
    .trim()
    .toUpperCase()
    .replace(/^#ORD-?/, 'OR-')
    .replace(/\s+/g, '');
  const m = t.match(/^([A-Z]{2})-?(\d{3,})$/);
  if (!m || !NUMBER_KINDS[m[1]]) return null;
  return `${m[1]}-${m[2].replace(/^0+(?=\d)/, '')}`;
}

/** The page that shows a record (the list pages open their record through ?q=<number>). */
export function pageOfNumber(number: string): string | null {
  const kind = number.slice(0, 2);
  if (kind === 'OR') return orderPageOf(number);
  // Products and customers have their own page (owner, 2026-12-01) once the dashboard has read them.
  if (kind === 'PR') {
    const p = productsStore.getAll().find((x) => x.number === number);
    if (p) return `/products/${p.id}`;
  }
  if (kind === 'CU') {
    const c = customersStore.getAll().find((x) => x.number === number);
    if (c) return `/customers/${c.id}`;
  }
  const list: Record<string, string> = {
    CU: '/customers',
    RF: '/returns',
    RT: '/returns',
    EX: '/returns',
    DM: '/damaged',
    CL: '/collections',
    SH: '/shipping',
    PR: '/products',
    CA: '/categories',
    DC: '/discounts',
    AC: '/abandoned-carts',
  };
  return list[kind] ? `${list[kind]}?q=${number}` : null;
}

/** The page of an order number: its own page when read already, else the orders list searching for it. */
export const orderPageOf = (orderNumber: string) => {
  const o = ordersStore.getAll().find((x) => x.orderNumber === orderNumber);
  return o ? `/orders/${o.id}` : `/orders?q=${orderNumber}`;
};

/** The search a page opens with: ?q= (or ?search=) in the address, e.g. a number opened from another page. */
export const urlSearch = () => {
  const p = new URLSearchParams(window.location.search);
  return p.get('q') ?? p.get('search') ?? '';
};

/** Whether a record's number fits what was typed (the lists search by number too). */
export const numberMatches = (number: string | undefined, q: string) => {
  const clean = (s: string) => latinDigits(s).toLowerCase().replace(/[\s-]/g, '');
  return !!number && clean(number).includes(clean(q));
};
