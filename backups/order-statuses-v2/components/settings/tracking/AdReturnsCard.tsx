import { cn } from 'cn';
import type { FullOrder } from '@/types';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { formatMoney } from '@/lib/money';
import { SettingsCard } from '../SettingsCard';
import { PLATFORMS, type TrackingCardProps } from './tracking-config';

const GRID = 'grid grid-cols-[1.2fr_1fr_0.8fr_1fr_1fr_0.8fr] gap-2 px-3 py-2';
const money = (n: number) => formatMoney(Math.round(n));

/**
 * Card 4: per platform, the month's ad spend (typed by the merchant) against delivered orders,
 * giving the cost per delivered order and the return on ad spend. Only delivered orders count.
 */
export function AdReturnsCard({ t, set, orders }: TrackingCardProps & { orders: FullOrder[] }) {
  const delivered = orders.filter((o) => o.deliveryStatusLabel === 'تم التوصيل');
  return (
    <SettingsCard title="كم تجلب إعلاناتك؟" hint="يُحسب على الطلبات المسلّمة فعلًا، لا على الطلبات المطلوبة. سجّل ما أنفقته على كل منصة لترى تكلفة الطلب المسلّم والعائد على الإعلان.">
      <div className="rounded-container border border-[#C5CED9] overflow-hidden">
        <div className={`${GRID} bg-[#F1F4F7] text-[11px] font-bold text-[#526174] text-center border-b border-[#AAB6C5]`}>
          <span>المنصة</span>
          <span>الإنفاق هذا الشهر</span>
          <span>المسلّم</span>
          <span>قيمة المسلّم</span>
          <span>تكلفة الطلب المسلّم</span>
          <span>العائد</span>
        </div>
        {PLATFORMS.map((p) => {
          const list = delivered.filter((o) => o.source === p.source);
          const value = list.reduce((s, o) => s + o.total, 0);
          const spend = t.spend[p.key];
          return (
            <div key={p.key} className={`${GRID} items-center text-xs text-center border-b border-[#E1E7EE] last:border-b-0`}>
              <span className="flex items-center justify-center gap-1.5 font-bold text-[#17212F]">
                {p.icon}
                <span className="hidden md:inline">{p.name.split(' ')[0]}</span>
              </span>
              <MoneyInput value={spend} onChange={(v) => set({ spend: { ...t.spend, [p.key]: v } })} label={`إنفاق ${p.name}`} />
              <span className="font-bold">{list.length}</span>
              <span className="font-bold">{money(value)}</span>
              <span className="font-bold">{spend && list.length ? money(spend / list.length) : '-'}</span>
              <span className={cn('font-bold', spend && value / spend >= 1 ? 'text-[#007E33]' : 'text-rose-600')}>{spend ? `${(value / spend).toFixed(1)}x` : '-'}</span>
            </div>
          );
        })}
      </div>
    </SettingsCard>
  );
}
