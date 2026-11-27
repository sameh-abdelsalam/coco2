import { cn } from 'cn';
import type { FullOrder } from '@/types';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { formatMoney } from '@/lib/money';
import { SettingsCard } from '../SettingsCard';
import { PLATFORMS, type TrackingCardProps } from './tracking-config';
import { moneySummary } from '@/lib/order-flow/ledger';

const GRID = 'grid grid-cols-[1.2fr_1fr_0.8fr_1fr_1fr_0.8fr] gap-2 px-3 py-2';
const money = (n: number) => formatMoney(Math.round(n));

/** Orders that reached the customer and kept at least part of their value. */
const KEPT: FullOrder['deliveryStatus'][] = ['delivered', 'partial_return', 'exchanged'];

/** What the store kept from an order: the order value minus every refund. */
const keptValue = (o: FullOrder) => Math.max(o.total - moneySummary(o).refunded, 0);

/**
 * Card 4: per platform, the month's ad spend (typed by the merchant) against delivered orders,
 * giving the cost per delivered order and the return on ad spend. Only delivered orders count, and
 * their value is what the store kept after returns and refunds (a full return counts as nothing).
 */
export function AdReturnsCard({ t, set, orders }: TrackingCardProps & { orders: FullOrder[] }) {
  const delivered = orders.filter((o) => KEPT.includes(o.deliveryStatus));
  return (
    <SettingsCard title="كم تجلب إعلاناتك؟" hint="يُحسب على الطلبات المسلّمة فعلًا بعد خصم المرتجعات، لا على الطلبات المطلوبة. سجّل ما أنفقته على كل منصة لترى تكلفة الطلب المسلّم والعائد على الإعلان.">
      <div className="rounded-container border border-[#E6E6E6] overflow-hidden">
        <div className={`${GRID} bg-[#F2F2F2] text-[12.5px] font-bold text-[#555555] text-center border-b border-[#CCCCCC]`}>
          <span>المنصة</span>
          <span>الإنفاق هذا الشهر</span>
          <span>المسلّم</span>
          <span>الصافي بعد المرتجعات</span>
          <span>تكلفة الطلب المسلّم</span>
          <span>العائد</span>
        </div>
        {PLATFORMS.map((p) => {
          const list = delivered.filter((o) => o.source === p.source);
          const value = list.reduce((s, o) => s + keptValue(o), 0);
          const spend = t.spend[p.key];
          return (
            <div key={p.key} className={`${GRID} items-center text-xs text-center border-b border-[#E6E6E6] last:border-b-0`}>
              <span className="flex items-center justify-center gap-1.5 font-bold text-[#333333]">
                {p.icon}
                <span className="hidden md:inline">{p.name.split(' ')[0]}</span>
              </span>
              <MoneyInput value={spend} onChange={(v) => set({ spend: { ...t.spend, [p.key]: v } })} label={`إنفاق ${p.name}`} />
              <span className="font-bold">{list.length}</span>
              <span className="font-bold">{money(value)}</span>
              <span className="font-bold">{spend && list.length ? money(spend / list.length) : '-'}</span>
              <span className={cn('font-bold', spend && value / spend >= 1 ? 'text-[#BD0000]' : 'text-rose-600')}>{spend ? `${(value / spend).toFixed(1)}x` : '-'}</span>
            </div>
          );
        })}
      </div>
    </SettingsCard>
  );
}
