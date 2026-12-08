import { printDocument, esc } from './frame';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';

/**
 * The invoice of one paid subscription payment (owner 2026-12-08: the subscription details, the
 * platform name, logo and site; no company data). Opened from «سجل المدفوعات»; the WhatsApp "subscription active" message links there.
 */
export interface InvoiceInput {
  storeName: string;
  amount: number;
  method: string;
  ref: string;
  paidAt: string;
}

const CSS = `
  .inv { padding: 18mm; font-size: 13px; }
  .brand { font-size: 24px; font-weight: 500; font-feature-settings: 'ss01'; }
  .brand span { color: #0F9D58; }
  .head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1px solid #A8A8A8; padding-bottom: 4mm; }
  .site { font-size: 12px; color: #555555; }
  h1 { font-size: 18px; margin: 10mm 0 6mm; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #A8A8A8; padding: 3mm 4mm; text-align: right; }
  th { width: 40%; background: #F4FBF7; }
  .total td, .total th { font-size: 15px; font-weight: 500; }
`;

/** The platform's own site, from the dashboard address (dashboard.<BASE_DOMAIN>). */
const site = location.hostname.replace(/^dashboard\./, '');

export async function printSubscriptionInvoice(p: InvoiceInput): Promise<void> {
  const row = (label: string, value: string, cls = '') => `<tr class="${cls}"><th>${esc(label)}</th><td>${value}</td></tr>`;
  const body = `<div class="inv">
    <div class="head">
      <div><div class="brand"><span>كوكو</span> أوردرز</div><div class="site">منصة كوكو أوردرز للتجارة الإلكترونية</div></div>
      <div class="site num">${esc(site)}</div>
    </div>
    <h1>فاتورة اشتراك</h1>
    <table>
      ${row('المتجر', esc(p.storeName))}
      ${row('البيان', 'اشتراك منصة كوكو أوردرز')}
      ${row('تاريخ الدفع', `<span class="num">${esc(formatCairoTime(p.paidAt))}</span>`)}
      ${row('طريقة الدفع', esc(p.method))}
      ${row('رقم العملية', `<span class="num">${esc(p.ref || 'لا يوجد')}</span>`)}
      ${row('المبلغ المدفوع', `<span class="num">${esc(formatMoney(p.amount))}</span>`, 'total')}
    </table>
  </div>`;
  await printDocument('فاتورة اشتراك', 'A4', CSS, body);
}
