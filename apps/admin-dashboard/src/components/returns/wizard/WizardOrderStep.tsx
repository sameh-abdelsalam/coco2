import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from 'cn';
import { FieldError, inputCls } from '@/components/common/form';
import { isPaymentReceived } from '@/lib/payment-status';
import { formatMoney } from '@/lib/money';
import type { ReturnWizard } from './use-return-wizard';

/** Summary of the chosen order, also used by later steps. */
export function OrderSummary({ w }: { w: ReturnWizard }) {
  const { order, existing } = w;
  if (!order && !existing) return null;
  const cells = [
    ['رقم الطلب', order?.orderNumber ?? existing?.orderNumber],
    ['العميل', order?.customerName ?? existing?.customerName],
    ['المحافظة', w.governorate || 'غير محددة'],
    ['الدفع', order ? (isPaymentReceived(order.paymentStatus) ? 'مدفوع' : 'غير مدفوع') : '-'],
  ];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-center rounded-container bg-[#F8FAFC] border border-[#E2E5EB] p-3">
      {cells.map(([l, v]) => (
        <div key={l}>
          <span className="block text-[11px] text-[#64748B] pb-1 mb-1 border-b border-[#E60000]/20">{l}</span>
          <span className="font-bold text-[#1E2022]">{v}</span>
        </div>
      ))}
    </div>
  );
}

/** Step 1: find the order by number, customer name or phone. */
export function WizardOrderStep({ w }: { w: ReturnWizard }) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return w.orders.filter((o) => o.orderNumber.toLowerCase().includes(q) || o.customerName.toLowerCase().includes(q) || o.customerPhone.includes(q)).slice(0, 6);
  }, [query, w.orders]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#94A3B8]" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="رقم الطلب أو اسم العميل أو الموبايل"
          aria-label="البحث عن الطلب"
          className={cn(inputCls, 'pr-9', w.errors.order && '!border-rose-400')}
        />
        {results.length > 0 && (
          <ul className="motion-overlay absolute z-10 mt-1 w-full bg-white border border-[#E2E5EB] rounded-container shadow-lg overflow-hidden">
            {results.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => {
                    w.pickOrder(o);
                    setQuery('');
                  }}
                  className="motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <span className="font-bold font-mono text-[#1E2022]">{o.orderNumber}</span>
                  <span className="text-[#64748B]">{o.customerName}</span>
                  <span className="font-bold">{formatMoney(o.total)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <FieldError message={w.errors.order} />
      <OrderSummary w={w} />
    </div>
  );
}
