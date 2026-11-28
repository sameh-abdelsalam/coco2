import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Field, UnitInput, inputCls } from '@/components/common/form';
import { isApiMode } from '@/lib/api/client';
import { loadPerformance, saveSpend, type CampaignRow } from '@/lib/api/ads-api';
import { formatMoney } from '@/lib/money';
import type { FullOrder } from '@/types';
import { SettingsCard } from '../SettingsCard';
import { PLATFORMS, type TrackingCardProps } from './tracking-config';
import { chipCls } from '@/components/abandoned-carts/carts-config';

const RANGES = [
  { days: 7, label: 'آخر 7 أيام' },
  { days: 30, label: 'آخر 30 يومًا' },
  { days: 90, label: 'آخر 90 يومًا' },
];

const day = (d: Date) => d.toISOString().slice(0, 10);
const platformName = (id: string) => PLATFORMS.find((p) => p.key === id)?.name.split(' ')[0] ?? (id === 'direct' ? 'بدون إعلان' : id);
const platformIcon = (id: string) => PLATFORMS.find((p) => p.key === id)?.icon;

/** Without the API: the orders on screen grouped by platform and campaign. */
function fromOrders(orders: FullOrder[]): CampaignRow[] {
  const map = new Map<string, CampaignRow>();
  for (const o of orders) {
    const campaign = o.attribution?.campaign ?? '';
    const k = `${o.source}|${campaign}`;
    const r = map.get(k) ?? { platform: o.source, campaign, orders: 0, confirmed: 0, delivered: 0, refused: 0, cancelled: 0, revenue: 0, deliveredRevenue: 0, spend: 0, costPerDelivered: 0, returnOnSpend: 0, abandonedCarts: 0 };
    r.orders += 1;
    r.revenue += o.total;
    if (['confirmed', 'processing', 'shipped', 'delivered', 'partial_return', 'full_return', 'exchanged'].includes(o.deliveryStatus)) r.confirmed += 1;
    if (['delivered', 'partial_return', 'full_return', 'exchanged'].includes(o.deliveryStatus)) {
      r.delivered += 1;
      r.deliveredRevenue += o.total;
    }
    if (o.deliveryStatus === 'delivery_refused') r.refused += 1;
    if (o.deliveryStatus === 'cancelled_before_ship') r.cancelled += 1;
    map.set(k, r);
  }
  return [...map.values()].sort((a, b) => b.orders - a.orders);
}

/**
 * Performance per platform and campaign: orders, confirmed, delivered and refused, delivered
 * revenue, spend, cost per delivered order and return on spend. For cash on delivery the delivered
 * order is the real result, so the cost is counted on it.
 */
export function CampaignPerformanceCard({ orders }: TrackingCardProps & { orders: FullOrder[] }) {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<CampaignRow[]>([]);
  const [spend, setSpend] = useState({ platform: 'meta', campaign: '', amount: '' });

  const reload = useCallback(() => {
    if (!isApiMode) return setRows(fromOrders(orders));
    const to = new Date();
    const from = new Date(Date.now() - (days - 1) * 86400000);
    loadPerformance(day(from), day(to)).then(setRows, () => setRows([]));
  }, [days, orders]);
  useEffect(reload, [reload]);

  const addSpend = async () => {
    const amount = Number(spend.amount);
    if (!amount) return;
    if (await saveSpend(new Date().toISOString().slice(0, 7), spend.platform, spend.campaign.trim(), amount)) {
      setSpend((s) => ({ ...s, campaign: '', amount: '' }));
      reload();
    }
  };

  const head = ['المنصة والحملة', 'الطلبات', 'المؤكد', 'المُسلَّم', 'المرفوض', 'إيراد المُسلَّم', 'الإنفاق', 'تكلفة المُسلَّم', 'العائد'];
  return (
    <SettingsCard title="أداء الحملات" hint="الطلب المُسلَّم هو النتيجة الحقيقية للدفع عند الاستلام، لذلك تُحسب التكلفة والعائد عليه وليس على كل طلب جديد.">
      <div className="flex flex-wrap gap-1.5">
        {RANGES.map((r) => (
          <button key={r.days} type="button" onClick={() => setDays(r.days)} className={chipCls(days === r.days)}>
            {r.label}
          </button>
        ))}
      </div>
      <div className="rounded-container border border-[#C8C8C8] overflow-hidden">
        <table className="even-cols w-full table-auto text-center text-xs border-collapse">
          <thead>
            <tr className="bg-[#EAF7F0] border-b border-[#A8A8A8] text-[11px] font-bold text-[#555555]">
              {head.map((h) => (
                <th key={h} className="py-2 px-1 leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C8C8C8]">
            {rows.length === 0 && (
              <tr>
                <td colSpan={head.length} className="py-6 text-[#737373]">
                  لا توجد طلبات في هذه الفترة.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={`${r.platform}|${r.campaign}`}>
                <td className="py-2 px-1">
                  <span className="inline-flex items-center gap-1 font-bold text-[#333333]">
                    {platformIcon(r.platform)}
                    {platformName(r.platform)}
                  </span>
                  {r.campaign && <span className="block text-[10px] text-[#737373]">{r.campaign}</span>}
                </td>
                <td className="font-bold">{r.orders}</td>
                <td>{r.confirmed}</td>
                <td className="font-bold text-[#15803D]">{r.delivered}</td>
                <td className="text-rose-700">{r.refused}</td>
                <td>{formatMoney(r.deliveredRevenue)}</td>
                <td>{r.spend ? formatMoney(r.spend) : '-'}</td>
                <td className="font-bold text-[#0B5E3B]">{r.costPerDelivered ? formatMoney(r.costPerDelivered) : '-'}</td>
                <td className="font-bold">{r.returnOnSpend ? `${r.returnOnSpend.toFixed(1)}x` : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {isApiMode && (
        <div className="rounded-container border border-[#C8C8C8] p-3 space-y-2">
          <h3 className="text-xs font-bold text-[#333333]">إنفاق هذا الشهر</h3>
          <p className="text-[11px] text-[#737373]">اكتب ما أنفقته على المنصة أو على حملة بعينها (اسم الحملة كما في رابطها). الكتابة على نفس الحملة تستبدل المبلغ، و0 يحذفه.</p>
          <div className="flex flex-wrap gap-1.5">
            {PLATFORMS.map((p) => (
              <button key={p.key} type="button" onClick={() => setSpend((s) => ({ ...s, platform: p.key }))} className={chipCls(spend.platform === p.key)}>
                {p.icon}
                {p.name.split(' ')[0]}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_12rem_auto] gap-2 items-end">
            <Field label="الحملة (اختياري)">
              <input value={spend.campaign} onChange={(e) => setSpend((s) => ({ ...s, campaign: e.target.value }))} placeholder="مثل: عروض العيد" className={inputCls} />
            </Field>
            <Field label="المبلغ">
              <UnitInput value={spend.amount} onChange={(v) => setSpend((s) => ({ ...s, amount: v }))} unit="ج.م" />
            </Field>
            <button type="button" onClick={addSpend} className="motion-micro motion-press inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-control bg-[#0F9D58] hover:bg-[#0B5E3B] text-white text-sm font-bold cursor-pointer">
              <Plus className="w-4 h-4" />
              حفظ الإنفاق
            </button>
          </div>
        </div>
      )}
    </SettingsCard>
  );
}
