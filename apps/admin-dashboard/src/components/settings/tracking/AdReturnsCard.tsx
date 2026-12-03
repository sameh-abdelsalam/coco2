import { cn } from 'cn';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { formatMoney } from '@/lib/money';
import { SettingsCard } from '../SettingsCard';
import { PLATFORMS, type TrackingCardProps } from './tracking-config';
import { apiDay, monthStart, useAdSources } from './use-ad-sources';

const GRID = 'grid grid-cols-[1.2fr_1fr_0.8fr_1fr_1fr_0.8fr] gap-2 px-3 py-2';
const money = (n: number) => formatMoney(Math.round(n));

/**
 * Card 4: per platform, the month's ad spend (typed by the merchant) against the month's delivered
 * orders, giving the cost per delivered order and the return on ad spend. The server counts the
 * orders (`/admin/ads/sources`): only orders that reached the customer, valued at what the store
 * kept after returns and refunds (a full return counts as nothing).
 */
export function AdReturnsCard({ t, set }: TrackingCardProps) {
  const rows = useAdSources(monthStart(), apiDay(new Date()));
  return (
    <SettingsCard
      title="كم تجلب إعلاناتك؟"
      hint="يُحسب على طلبات هذا الشهر المسلّمة فعلًا بعد خصم المرتجعات، لا على الطلبات المطلوبة. سجّل ما أنفقته على كل منصة هذا الشهر لترى تكلفة الطلب المسلّم والعائد على الإعلان."
    >
      <div className="rounded-container border border-[#D4D4D4] overflow-hidden">
        <div className={`${GRID} bg-[#F2F2F2] text-[11px] font-bold text-[#000000] text-center border-b border-[#1ED760]`}>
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
            <div key={p.key} className={`${GRID} items-center text-xs text-center border-b border-[#D4D4D4] last:border-b-0`}>
              <span className="flex items-center justify-center gap-1.5 font-bold text-[#000000]">
                {p.icon}
                <span className="hidden md:inline">{p.name.split(' ')[0]}</span>
              </span>
              <MoneyInput value={spend} onChange={(v) => set({ spend: { ...t.spend, [p.key]: v } })} label={`إنفاق ${p.name}`} />
              {rows === undefined ? (
                <span className="col-span-4 flex justify-center">
                  <DotsSpinner />
                </span>
              ) : rows === null ? (
                <span className="col-span-4 text-[#000000]">تعذّر تحميل الطلبات.</span>
              ) : (
                <>
                  <span className="font-bold">{delivered}</span>
                  <span className="font-bold">{money(value)}</span>
                  <span className="font-bold">{spend && delivered ? money(spend / delivered) : '-'}</span>
                  <span className={cn('font-bold', spend && value / spend >= 1 ? 'text-[#000000]' : 'text-[#000000]')}>{spend ? `${(value / spend).toFixed(1)}x` : '-'}</span>
                </>
              )}
            </div>
          );
        })}
      </div>
    </SettingsCard>
  );
}
