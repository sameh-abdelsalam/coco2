import { Compass } from 'lucide-react';
import { formatMoney } from '@/lib/money';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { Card } from '@/components/ui/card';
import { sourceLabel } from './tracking-config';
import { useAdSources } from './use-ad-sources';

/** Card 6: every order grouped by source (counted on the server), most orders first, with a bar relative to the top source. */
export function OrderSourcesCard() {
  const rows = useAdSources();
  const maxCount = Math.max(1, ...(rows ?? []).map((r) => r.orders));

  return (
    <Card icon={Compass} title="من أين جاءت الطلبات؟" description="طلبات المتجر حسب مصدر العميل (UTM أو الموقع الذي جاء منه، أو مباشر).">
      {rows === undefined ? (
        <div className="flex justify-center py-3">
          <DotsSpinner />
        </div>
      ) : rows === null ? (
        <p className="text-xs text-rose-700 text-center py-2">تعذّر تحميل مصادر الطلبات.</p>
      ) : rows.length === 0 ? (
        <p className="text-xs text-[var(--c-muted)] text-center py-2">لا توجد طلبات بعد.</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.source} className="grid grid-cols-[6rem_1fr_6rem] gap-3 items-center text-xs">
              <span className="font-bold text-[var(--c-text)]">{sourceLabel(r.source)}</span>
              <div className="h-2.5 rounded-full bg-[var(--c-brand-soft)] overflow-hidden">
                <div className="h-full w-full bg-[var(--c-brand)] origin-right" style={{ transform: `scaleX(${r.orders / maxCount})` }} />
              </div>
              <span className="text-[var(--c-text-2)] text-left" dir="ltr">
                {r.orders} · {formatMoney(Math.round(r.revenue))}
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
