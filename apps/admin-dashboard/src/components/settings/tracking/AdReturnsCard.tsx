import type React from 'react';
import { TrendingUp } from 'lucide-react';
import { cn } from 'cn';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { formatMoney } from '@/lib/money';
import { ReportTable } from '@/components/dashboard/ReportTable';
import { Card } from '@/components/ui/card';
import { useLastSeen } from '@/lib/last-seen';
import { loadPerformance } from '@/lib/api/ads-api';
import { PLATFORMS } from './tracking-config';
import { monthStart, useAdSources } from './use-ad-sources';
import { todayISO } from '@/lib/order-dates';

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
      {rows === null && <p className="text-xs text-rose-700">تعذّر تحميل الطلبات.</p>}
      <ReportTable
        headers={['المنصة', 'الإنفاق هذا الشهر', 'المسلّم', 'الصافي بعد المرتجعات', 'تكلفة الطلب المسلّم', 'العائد']}
        rows={PLATFORMS.map((p) => {
          const row = rows?.find((r) => r.source === p.source);
          const delivered = row?.delivered ?? 0;
          const value = row?.kept ?? 0;
          const spend = spendOf(p.key);
          const known = (v: React.ReactNode) => (rows ? v : rows === null ? '-' : <DotsSpinner />);
          return [
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--c-text)]">
              {p.icon}
              {p.name.split(' (')[0]}
            </span>,
            perf ? money(spend) : '-',
            known(delivered),
            known(money(value)),
            known(spend && delivered ? money(spend / delivered) : '-'),
            known(
              <span className={cn('font-bold', spend && value / spend >= 1 ? 'text-[var(--c-brand)]' : 'text-rose-600')}>{spend ? `${(value / spend).toFixed(1)}x` : '-'}</span>,
            ),
          ];
        })}
      />
    </Card>
  );
}
