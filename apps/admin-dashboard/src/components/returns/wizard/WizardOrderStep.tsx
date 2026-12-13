import { useState } from 'react';
import { useOrderSearch } from '@/components/orders/use-order-search';
import { Search } from 'lucide-react';
import { cn } from 'cn';
import { FloatingList } from '@/components/common/FloatingList';
import { FieldError, inputCls } from '@/components/common/form';
import { getPaymentStatus } from '@/lib/payment-status';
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
    // The order's real payment status (a partly paid order is not «غير مدفوع»; third live review, H-11).
    ['الدفع', order ? getPaymentStatus(order.paymentStatus).label : '-'],
  ];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-center rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)] p-3">
      {cells.map(([l, v]) => (
        <div key={l}>
          <span className="block text-[11px] text-[var(--c-text-2)] pb-1 mb-1 border-b border-[var(--c-brand)]/20">{l}</span>
          <span className="font-bold text-[var(--c-text)]">{v}</span>
        </div>
      ))}
    </div>
  );
}

/** Step 1: find the order by number, customer name or phone. */
export function WizardOrderStep({ w }: { w: ReturnWizard }) {
  const [query, setQuery] = useState('');
  const results = useOrderSearch(query);

  return (
    <div className="space-y-3">
      <FloatingList
        open={results.length > 0}
        onClose={() => setQuery('')}
        list={
          <ul>
            {results.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => {
                    w.pickOrder(o);
                    setQuery('');
                  }}
                  className="motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[var(--c-brand-soft)] cursor-pointer"
                >
                  <span className="font-bold font-mono text-[var(--c-text)]">{o.orderNumber}</span>
                  <span className="text-[var(--c-text-2)]">{o.customerName}</span>
                  <span className="font-bold">{formatMoney(o.total)}</span>
                </button>
              </li>
            ))}
          </ul>
        }
      >
        <div className="relative">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--c-muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="رقم الطلب أو اسم العميل أو الموبايل"
            aria-label="البحث عن الطلب"
            className={cn(inputCls, 'pr-9', w.errors.order && '!border-rose-400')}
          />
        </div>
      </FloatingList>
      <FieldError message={w.errors.order} />
      <OrderSummary w={w} />
    </div>
  );
}
