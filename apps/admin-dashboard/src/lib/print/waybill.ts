import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import type { FullOrder } from '@/types';
import { formatMoney } from '@/lib/money';
import { moneySummary } from '@/lib/order-flow/ledger';
import { esc, printDocument } from './frame';
import { WAYBILL_PAPERS, type WaybillPaper } from './paper';

/** The amount the courier collects from the customer. */
export const amountDue = (o: FullOrder) => moneySummary(o).dueOnDelivery;

/** Code 128 barcode of the order number (read by every courier scanner), drawn by JsBarcode. */
function barcode(text: string): string {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(svg, text, { format: 'CODE128', displayValue: false, margin: 0, height: 40, width: 2, background: '#ffffff', lineColor: '#000000' });
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'bars');
  return svg.outerHTML;
}

function waybill(o: FullOrder, storeName: string, qr: string): string {
  const items = (o.items ?? []).map((i) => `<li><span>${esc(i.name)}${i.variant ? ` (${esc(i.variant)})` : ''}</span><span class="num">x ${i.quantity}</span></li>`).join('');
  const place = [o.customerGovernorate ?? o.customerCity, o.customerArea].filter(Boolean).map(esc).join(' - ');
  const tracking = o.trackingNumber && o.trackingNumber !== '-' ? `<div class="row"><span class="k">رقم التتبع</span><span class="num">${esc(o.trackingNumber)}</span></div>` : '';
  const alt = o.customerAltPhone ? ` / ${esc(o.customerAltPhone)}` : '';
  return `<article class="wb">
    <header><span class="store">${esc(storeName)}</span><span class="carrier">${esc(o.carrierLabel)}</span></header>
    <div class="ids">
      <div class="code">${barcode(o.orderNumber)}<div class="num ord">${esc(o.orderNumber)}</div></div>
      <div class="qr">${qr}</div>
    </div>
    <div class="to">
      <div class="row"><span class="k">إلى</span><span class="v name">${esc(o.customerName)}</span></div>
      <div class="row"><span class="k">موبايل</span><span class="num v">${esc(o.customerPhone)}${alt}</span></div>
      <div class="row"><span class="k">المنطقة</span><span class="v">${place}</span></div>
      <div class="row addr"><span class="k">العنوان</span><span class="v">${esc(o.customerAddress)}</span></div>
      ${tracking}
    </div>
    <ul class="items">${items}</ul>
    <div class="due"><span>المطلوب تحصيله</span><span class="amount">${esc(formatMoney(amountDue(o)))}</span></div>
    ${o.notes ? `<div class="notes">ملاحظات: ${esc(o.notes)}</div>` : ''}
  </article>`;
}

/** Layout of one waybill for a paper; sizes scale with the waybill's width so every size reads well. */
function css(paper: WaybillPaper): string {
  const p = WAYBILL_PAPERS.find((x) => x.id === paper)!;
  const u = p.width / 100; // 1 at 100 mm wide
  const height = p.height ? `height: ${p.height}mm;` : '';
  const grid =
    p.perPage === 4
      ? `.page { width: 210mm; height: 297mm; display: grid; grid-template-columns: 105mm 105mm; grid-template-rows: 148.5mm 148.5mm; page-break-after: always; }
         .page:last-child { page-break-after: auto; } .wb { border: 0.3mm dashed #000; }`
      : `.page { page-break-after: always; } .page:last-child { page-break-after: auto; }`;
  return `${grid}
    .wb { width: ${p.width}mm; ${height} padding: ${3 * u}mm; display: flex; flex-direction: column; gap: ${1.6 * u}mm;
      font-size: ${3.2 * u}mm; line-height: 1.35; overflow: hidden; break-inside: avoid; }
    header { display: flex; justify-content: space-between; align-items: center; border-bottom: 0.5mm solid #000; padding-bottom: ${1.5 * u}mm; font-size: ${4 * u}mm; }
    .ids { display: flex; align-items: center; gap: ${2 * u}mm; }
    .code { flex: 1; text-align: center; }
    .bars { width: 100%; height: ${12 * u}mm; }
    .ord { font-size: ${4.6 * u}mm; letter-spacing: 0.4mm; margin-top: 0.8mm; }
    .qr svg { width: ${18 * u}mm; height: ${18 * u}mm; }
    .to { border: 0.4mm solid #000; padding: ${1.6 * u}mm; }
    .row { display: flex; gap: ${2 * u}mm; }
    .k { min-width: ${14 * u}mm; opacity: 0.75; }
    .v { flex: 1; }
    .name { font-size: ${3.8 * u}mm; }
    .addr .v { overflow-wrap: anywhere; }
    .items { list-style: none; margin: 0; padding: 0; font-size: ${2.9 * u}mm; flex: 1; min-height: 0; overflow: hidden; }
    .items li { display: flex; justify-content: space-between; gap: 2mm; border-bottom: 0.2mm dotted #000; padding: 0.6mm 0; }
    header, .to, .due, .notes { flex-shrink: 0; }
    .due { display: flex; justify-content: space-between; align-items: center; border: 0.6mm solid #000; padding: ${1.6 * u}mm ${2 * u}mm; }
    .amount { font-size: ${5 * u}mm; }
    .notes { font-size: ${2.8 * u}mm; overflow-wrap: anywhere; }`;
}

/** Prints one waybill per order on the chosen paper. */
export async function printWaybills(orders: FullOrder[], storeName: string, paper: WaybillPaper): Promise<void> {
  const p = WAYBILL_PAPERS.find((x) => x.id === paper)!;
  const qrs = await Promise.all(orders.map((o) => QRCode.toString(o.orderNumber, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })));
  const labels = orders.map((o, i) => waybill(o, storeName, qrs[i]));
  const pages: string[] = [];
  for (let i = 0; i < labels.length; i += p.perPage) pages.push(`<div class="page">${labels.slice(i, i + p.perPage).join('')}</div>`);
  await printDocument('بوالص الشحن', p.page, css(paper), pages.join(''));
}
