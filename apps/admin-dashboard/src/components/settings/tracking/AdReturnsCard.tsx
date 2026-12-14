import { SectionActions } from '@/components/common/form';
import { TrendingUp } from 'lucide-react';
import { cn } from 'cn';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { formatMoney } from '@/lib/money';
import { Card } from '@/components/ui/card';
import { PLATFORMS, type TrackingCardProps } from './tracking-config';
import { monthStart, useAdSources } from './use-ad-sources';
import { todayISO } from '@/lib/order-dates';

const GRID = 'grid grid-cols-[1.2fr_1fr_0.8fr_1fr_1fr_0.8fr] gap-2 px-3 py-2';
const money = (n: number) => formatMoney(Math.round(n));

/**
 * Card 4: per platform, the month's ad spend (typed by the merchant) against the month's delivered
 * orders, giving the cost per delivered order and the return on ad spend. The server counts the
 * orders (`/admin/ads/sources`): only orders that reached the customer, valued at what the store
 * kept after returns and refunds (a full return counts as nothing).
 */
export function AdReturnsCard({ t, set, section }: TrackingCardProps) {
  const rows = useAdSources(monthStart(), todayISO());
  return (
    <Card
      icon={TrendingUp}
      title="كم تجلب إعلاناتك؟"
      description="يُحسب على طلبات هذا الشهر المسلّمة فعلًا بعد خصم المرتجعات، لا على الطلبات المطلوبة. سجّل ما أنفقته على كل منصة هذا الشهر لترى تكلفة الطلب المسلّم والعائد على الإعلان."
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
          const spend = t.spend[p.key];
          return (
            <div key={p.key} className={`${GRID} items-center text-xs text-center border-b border-[var(--c-line)] last:border-b-0`}>
              <span className="flex items-center justify-center gap-1.5 font-bold text-[var(--c-text)]">
                {p.icon}
                <span className="hidden md:inline">{p.name.split(' ')[0]}</span>
              </span>
              <MoneyInput value={spend} onChange={(v) => set({ spend: { ...t.spend, [p.key]: v } })} label={`إنفاق ${p.name}`} />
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

      {section && <SectionActions saveLabel="حفظ المصروفات" section={section} />}
    </Card>
  );
}
