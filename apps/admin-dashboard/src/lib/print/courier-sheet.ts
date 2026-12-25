import { countWords } from '@/lib/count-words';
import type { FullOrder } from '@/types';
import { formatMoney } from '@/lib/money';
import { esc, printDocument } from './frame';
import { SHEET_PAPERS, type SheetPaper } from './paper';
import { amountDue } from './waybill';

const place = (o: FullOrder) => [o.customerGovernorate ?? o.customerCity, o.customerArea].filter(Boolean).map(esc).join(' - ');

function table(list: FullOrder[], total: number): string {
  const rows = list
    .map(
      (o, i) => `<tr><td class="num">${i + 1}</td><td class="num">${esc(o.orderNumber)}</td><td>${esc(o.customerName)}</td>
        <td class="num">${esc(o.customerPhone)}</td><td>${place(o)}</td><td class="addr">${esc(o.customerAddress)}</td>
        <td>${esc(formatMoney(amountDue(o)))}</td><td class="sig"></td></tr>`,
    )
    .join('');
  return `<table><thead><tr><th>#</th><th>الطلب</th><th>العميل</th><th>الموبايل</th><th>المنطقة</th><th>العنوان</th><th>التحصيل</th><th>ملاحظة / توقيع العميل</th></tr></thead>
    <tbody>${rows}</tbody>
    <tfoot><tr><td colspan="6">إجمالي المطلوب تحصيله (${countWords(list.length, 'order')})</td><td>${esc(formatMoney(total))}</td><td></td></tr></tfoot></table>`;
}

function rollList(list: FullOrder[], total: number): string {
  const items = list
    .map(
      (o, i) => `<div class="item"><div class="line"><span class="num">${i + 1}. ${esc(o.orderNumber)}</span><span>${esc(formatMoney(amountDue(o)))}</span></div>
        <div>${esc(o.customerName)} - <span class="num">${esc(o.customerPhone)}</span></div><div>${place(o)}: ${esc(o.customerAddress)}</div></div>`,
    )
    .join('');
  return `${items}<div class="line total"><span>الإجمالي (${list.length})</span><span>${esc(formatMoney(total))}</span></div>`;
}

const ROLL_CSS = `.sheet { width: 80mm; padding: 3mm; font-size: 3.2mm; page-break-after: always; } .sheet:last-child { page-break-after: auto; }
  h1 { font-size: 4.2mm; margin: 0 0 1mm; } p { margin: 0 0 2mm; } .item { border-bottom: 0.3mm dashed #000; padding: 1.5mm 0; }
  .line { display: flex; justify-content: space-between; } .total { border-top: 0.5mm solid #000; margin-top: 2mm; padding-top: 1.5mm; font-size: 3.8mm; }
  .sign { display: flex; flex-direction: column; gap: 4mm; margin-top: 6mm; }`;

const PAGE_CSS = `.sheet { padding: 10mm; font-size: 3.2mm; page-break-after: always; } .sheet:last-child { page-break-after: auto; }
  h1 { font-size: 5mm; margin: 0 0 1mm; } p { margin: 0; } table { width: 100%; border-collapse: collapse; margin-top: 3mm; }
  th, td { border: 0.3mm solid #000; padding: 1.6mm; text-align: center; vertical-align: top; } thead { display: table-header-group; }
  tr { break-inside: avoid; } th { background: #e8e8e8; } td.addr { text-align: right; overflow-wrap: anywhere; } td.sig { min-width: 28mm; }
  tfoot td { font-size: 3.6mm; } .sign { display: flex; justify-content: space-between; margin-top: 10mm; }`;

/** Prints the courier sheet: orders grouped by courier or company, amounts to collect, signatures. */
export async function printCourierSheet(orders: FullOrder[], storeName: string, paper: SheetPaper): Promise<void> {
  const p = SHEET_PAPERS.find((x) => x.id === paper)!;
  const roll = paper === 'roll_80';
  const groups = new Map<string, FullOrder[]>();
  for (const o of orders) {
    const key = o.carrierLabel || 'بدون مندوب';
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  const today = new Date().toLocaleDateString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
  const body = [...groups.entries()]
    .map(([carrier, list]) => {
      const total = list.reduce((s, o) => s + amountDue(o), 0);
      return `<section class="sheet"><h1>كشف التوصيل: ${esc(carrier)}</h1><p>${esc(storeName)} - ${esc(today)}</p>
        ${roll ? rollList(list, total) : table(list, total)}
        <div class="sign"><span>توقيع المندوب: ................</span><span>استلم المبلغ: ................</span></div></section>`;
    })
    .join('');
  await printDocument('كشف المندوب', p.page, roll ? ROLL_CSS : PAGE_CSS, body);
}
