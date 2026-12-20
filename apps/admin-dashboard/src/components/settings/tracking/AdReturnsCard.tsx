import { TrendingUp } from 'lucide-react';
import { cn } from 'cn';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { formatMoney } from '@/lib/money';
import { Card } from '@/components/ui/card';
import { useLastSeen } from '@/lib/last-seen';
import { loadPerformance } from '@/lib/api/ads-api';
import { PLATFORMS } from './tracking-config';
import { monthStart, useAdSources } from './use-ad-sources';
import { todayISO } from '@/lib/order-dates';

const GRID = 'grid grid-cols-[1.2fr_1fr_0.8fr_1fr_1fr_0.8fr] gap-2 px-3 py-2';
const money = (n: number) => formatMoney(Math.round(n));

/**
 * Per platform, the month's ad spend against the month's delivered orders, giving the cost per
 * delivered order and the return on ad spend. The spend is the one the server keeps
 * (`/admin/ads/performance`: typed in «إنفاق هذا الشهر» or read from Meta), never typed here too.
 * The server counts the orders (`/admin/ads/sources`): only orders that reached the customer,
 * valued at what the store kept after returns and refunds (a full return counts as nothing).
 */
export function AdReturnsCard({ reloadKey = 0 }: { reloadKey?: number }) {
  const from = monthStart();
  const to = todayISO();
  const rows = useAdSources(from, to);
  const perf = useLastSeen(`ad-spend|${from}_${to}`, () => loadPerformance(from, to), { areas: ['orders', 'ads'], again: reloadKey, wait: 10_000 }).data;
  const spendOf = (platform: string) => perf?.filter((r) => r.platform === platform).reduce((sum, r) => sum + r.spend, 0) ?? 0;
  return (
    <Card
      icon={TrendingUp}
      title="كم تجلب إعلاناتك؟"
      description="يُحسب على طلبات هذا الشهر المسلّمة فعلًا بعد خصم المرتجعات، لا على الطلبات المطلوبة. الإنفاق من بطاقة «إنفاق هذا الشهر» أو من حساب إعلانات ميتا."
    >
      <div className="rounded-container border border-[var(--c-line)] overflow-hidden">
        <div className={`${GRID} bg-[var(--c-brand-soft)] text-[11px] font-bold text-[var(--c-text-2)] text-center border-b border-[var(--c-line-strong)]`}>
          <span>المنصة</span>
          <span>الإنفاق هذا الشهر</span>
          <span>المسلّم</span>
          <span>الصافي بعد المرتجعات</span>
          <span>تكلفة الطلب المسلّم</span>
          <span>العائد</span>
        </div>
        {PLATFORMS.map((p) => {
          const row = rows?.find((r) => r.source === p.source);
          const delivered = row?.delivered ?? 0;
          const value = row?.kept ?? 0;
          const spend = spendOf(p.key);
          return (
            <div key={p.key} className={`${GRID} items-center text-xs text-center border-b border-[var(--c-line)] last:border-b-0`}>
              <span className="flex items-center justify-center gap-1.5 font-bold text-[var(--c-text)]">
                {p.icon}
                <span className="hidden md:inline">{p.name.split(' ')[0]}</span>
              </span>
              <span className="font-bold">{perf ? money(spend) : '-'}</span>
              {rows === undefined ? (
                <span className="col-span-4 flex justify-center">
                  <DotsSpinner />
                </span>
              ) : rows === null ? (
                <span className="col-span-4 text-rose-700">تعذّر تحميل الطلبات.</span>
              ) : (
                <>
                  <span className="font-bold">{delivered}</span>
                  <span className="font-bold">{money(value)}</span>
                  <span className="font-bold">{spend && delivered ? money(spend / delivered) : '-'}</span>
                  <span className={cn('font-bold', spend && value / spend >= 1 ? 'text-[var(--c-brand)]' : 'text-rose-600')}>{spend ? `${(value / spend).toFixed(1)}x` : '-'}</span>
                </>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
