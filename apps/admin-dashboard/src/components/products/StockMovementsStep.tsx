import { useEffect, useState } from 'react';
import { PackageSearch } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DetailsTable } from '@/components/data-table';
import { OrderLink } from '@/components/data-table/record-no';
import { api } from '@/lib/api/client';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { cairoFormat } from '@/lib/order-dates';
import { DateLines } from '@/components/common/DateLines';

interface Movement {
  id: number;
  variantName?: string;
  change: number;
  stockAfter: number;
  reason: 'order' | 'release' | 'return' | 'edit' | 'initial';
  reference?: string;
  by?: string;
  at: string;
}

const REASONS: Record<Movement['reason'], string> = {
  order: 'طلب أخذ القطع',
  release: 'عادت من طلب ملغي أو معدّل',
  return: 'مرتجع وصل',
  edit: 'تعديل المخزون',
  initial: 'مخزون أول',
};
const timeFmt = cairoFormat({ timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: 'numeric', minute: '2-digit' });

/**
 * The product's stock movement log (owner, 2026-11-29): every piece that left or came back, why,
 * for which order and by whom, newest first (GET /admin/stock/movements).
 */
export function StockMovementsStep({ productId }: { productId: string }) {
  // 'failed': a load error is said as one, never shown as an empty log.
  const [list, setList] = useState<Movement[] | 'failed' | null>(null);
  useEffect(() => {
    let alive = true;
    api<{ data: Movement[] }>('GET', `/admin/stock/movements?product=${encodeURIComponent(productId)}`)
      .then((res) => alive && setList(res.data ?? []))
      .catch(() => alive && setList('failed'));
    return () => {
      alive = false;
    };
  }, [productId]);
  return (
    <Card icon={PackageSearch} title="حركة المخزون" description="كل قطعة خرجت أو عادت، وسببها، والطلب الذي أخذها.">
      {list === null ? (
        <div className="flex justify-center py-6">
          <DotsSpinner />
        </div>
      ) : list === 'failed' ? (
        <p className="text-xs text-rose-700 text-center py-4">تعذّر تحميل حركة المخزون. أعد فتح الصفحة للمحاولة مرة أخرى.</p>
      ) : list.length === 0 ? (
        <p className="text-xs text-[var(--c-muted)] text-center py-4">لا توجد حركات بعد. تظهر هنا أول حركة عند أول طلب أو تعديل للمخزون.</p>
      ) : (
        <DetailsTable
          headers={['الوقت', 'المتغير', 'الحركة', 'السبب', 'الطلب', 'المتاح بعدها']}
          rows={list.map((m) => [
            <span className="text-[var(--c-text-2)]">
              <DateLines text={timeFmt.format(new Date(m.at))} />
              {m.by ? ` · ${m.by}` : ''}
            </span>,
            m.variantName || 'أساسي',
            <span className={m.change < 0 ? 'text-rose-700' : 'text-[var(--c-brand)]'} dir="ltr">
              {m.change > 0 ? `+${m.change}` : m.change}
            </span>,
            REASONS[m.reason] ?? m.reason,
            m.reference?.startsWith('OR-') ? <OrderLink orderNumber={m.reference} /> : m.reference || '-',
            m.stockAfter,
          ])}
        />
      )}
    </Card>
  );
}
