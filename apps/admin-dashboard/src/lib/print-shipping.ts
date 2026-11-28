import type { FullOrder } from '@/types';
import { formatMoney } from '@/lib/money';
import QRCode from 'qrcode';
import { moneySummary } from '@/lib/order-flow/ledger';

/** The amount the courier collects from the customer. */
const MONEY_DUE = (o: FullOrder) => moneySummary(o).dueOnDelivery;

/**
 * Printable shipping papers (plan PLAN_shipping_production_2026-11-28): the waybill (A6, one per
 * page, with a QR code of the order number that any phone scans) and the courier's daily sheet (orders per
 * courier with the amounts to collect and signature lines). Both open in a print window built
 * here, with no outside library and no outside font request.
 */

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const BASE_CSS = `
  @font-face { font-family: Vodafone; src: url('${window.location.origin}/fonts/vodafone/vodafone-regular-ar.woff') format('woff'); unicode-range: U+0600-06FF, U+0750-077F, U+FB50-FDFF, U+FE70-FEFF; }
  @font-face { font-family: Vodafone; src: url('${window.location.origin}/fonts/vodafone/vodafone-regular-en.woff') format('woff'); unicode-range: U+0000-00FF; }
  @page { margin: 8mm; }
  * { box-sizing: border-box; } b, strong, th { font-weight: 400; }
  body { font-family: Vodafone, Tahoma, Arial, sans-serif; font-weight: 400; font-synthesis: none; color: #111; margin: 0; direction: rtl; }
  .num { direction: ltr; unicode-bidi: embed; }
`;

function openPrint(title: string, css: string, body: string) {
  const w = window.open('', '_blank', 'width=900,height=700');
  if (!w) return false;
  w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title>
    <style>${BASE_CSS}${css}</style></head><body>${body}<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`);
  w.document.close();
  return true;
}

/** Prints one waybill per order; returns false when the browser blocked the print window. */
export async function printWaybills(orders: FullOrder[], storeName: string): Promise<boolean> {
  const codes = await Promise.all(orders.map((o) => QRCode.toString(o.orderNumber, { type: 'svg', margin: 0, width: 90 })));
  const labels = orders
    .map((o, index) => {
      const items = (o.items ?? []).map((i) => `<li>${esc(i.name)}${i.variant ? ` (${esc(i.variant)})` : ''} × <span class="num">${i.quantity}</span></li>`).join('');
      const due = MONEY_DUE(o);
      return `<section class="label">
        <header><b>${esc(storeName)}</b><span>${esc(o.carrierLabel)}</span></header>
        <div class="code"><div class="qr">${codes[index]}</div><div class="num big">${esc(o.orderNumber)}</div></div>
        <table>
          <tr><th>العميل</th><td>${esc(o.customerName)}</td></tr>
          <tr><th>الموبايل</th><td class="num">${esc(o.customerPhone)}${o.customerAltPhone ? ` / ${esc(o.customerAltPhone)}` : ''}</td></tr>
          <tr><th>المحافظة</th><td>${esc(o.customerGovernorate ?? o.customerCity)}${o.customerArea ? ` - ${esc(o.customerArea)}` : ''}</td></tr>
          <tr><th>العنوان</th><td>${esc(o.customerAddress)}</td></tr>
          ${o.trackingNumber && o.trackingNumber !== '-' ? `<tr><th>رقم التتبع</th><td class="num">${esc(o.trackingNumber)}</td></tr>` : ''}
        </table>
        <ul>${items}</ul>
        <div class="due">المطلوب تحصيله: <b>${esc(formatMoney(due))}</b></div>
        ${o.notes ? `<div class="notes">ملاحظات: ${esc(o.notes)}</div>` : ''}
      </section>`;
    })
    .join('');
  return openPrint(
    'بوالص الشحن',
    `.label { width: 100mm; min-height: 140mm; border: 1.5px solid #111; padding: 4mm; margin: 0 auto; page-break-after: always; font-size: 12px; }
     .label:last-child { page-break-after: auto; }
     header { display: flex; justify-content: space-between; border-bottom: 1px solid #111; padding-bottom: 2mm; font-size: 14px; }
     .code { text-align: center; margin: 3mm 0; } .qr svg { width: 26mm; height: 26mm; } .big { font-size: 18px; letter-spacing: 1px; }
     table { width: 100%; border-collapse: collapse; } th { text-align: right; width: 22mm; color: #444; font-weight: 400; vertical-align: top; padding: 1mm 0; } td { padding: 1mm 0; }
     ul { margin: 2mm 0; padding-inline-start: 5mm; } .due { border: 1.5px solid #111; padding: 2mm; text-align: center; font-size: 16px; margin-top: 2mm; }
     .notes { margin-top: 2mm; font-size: 11px; }`,
    labels,
  );
}

/** Prints the courier sheet: the orders grouped by courier or company with the amounts to collect. */
export function printCourierSheet(orders: FullOrder[], storeName: string): boolean {
  const groups = new Map<string, FullOrder[]>();
  for (const o of orders) groups.set(o.carrierLabel || 'بدون مندوب', [...(groups.get(o.carrierLabel || 'بدون مندوب') ?? []), o]);
  const today = new Date().toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const sheets = [...groups.entries()]
    .map(([carrier, list]) => {
      const total = list.reduce((s, o) => s + MONEY_DUE(o), 0);
      const rows = list
        .map(
          (o, i) => `<tr><td class="num">${i + 1}</td><td class="num">${esc(o.orderNumber)}</td><td>${esc(o.customerName)}</td><td class="num">${esc(o.customerPhone)}</td>
            <td>${esc(o.customerGovernorate ?? o.customerCity)}${o.customerArea ? ` - ${esc(o.customerArea)}` : ''}</td><td>${esc(o.customerAddress)}</td>
            <td class="num">${esc(formatMoney(MONEY_DUE(o)))}</td><td></td></tr>`,
        )
        .join('');
      return `<section class="sheet"><h1>كشف التوصيل: ${esc(carrier)}</h1><p>${esc(storeName)} - ${esc(today)} - عدد الطلبات: <span class="num">${list.length}</span></p>
        <table><thead><tr><th>#</th><th>الطلب</th><th>العميل</th><th>الموبايل</th><th>المنطقة</th><th>العنوان</th><th>التحصيل</th><th>ملاحظة / توقيع العميل</th></tr></thead>
        <tbody>${rows}</tbody><tfoot><tr><td colspan="6">إجمالي المطلوب تحصيله</td><td class="num">${esc(formatMoney(total))}</td><td></td></tr></tfoot></table>
        <div class="sign"><span>توقيع المندوب: ..................</span><span>استلم المبلغ: ..................</span></div></section>`;
    })
    .join('');
  return openPrint(
    'كشف المندوب',
    `.sheet { page-break-after: always; font-size: 12px; } .sheet:last-child { page-break-after: auto; }
     h1 { font-size: 18px; margin: 0 0 2mm; } table { width: 100%; border-collapse: collapse; margin-top: 3mm; }
     th, td { border: 1px solid #333; padding: 2mm; text-align: center; } th { background: #eee; }
     tfoot td { font-size: 13px; } .sign { display: flex; justify-content: space-between; margin-top: 10mm; }`,
    sheets,
  );
}
