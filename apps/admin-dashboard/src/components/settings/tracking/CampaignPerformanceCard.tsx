import { isoDay, todayISO } from '@/lib/order-dates';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Field, UnitInput, chipCls, inputCls } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { loadPerformance, saveSpend, type CampaignRow } from '@/lib/api/ads-api';
import { errorMessage } from '@/lib/api/client';
import { formatMoney } from '@/lib/money';
import { notify } from '@/lib/notify';
import { SettingsCard } from '../SettingsCard';
import { PLATFORMS, type TrackingCardProps } from './tracking-config';
import { lastSeen, remember } from '@/lib/last-seen';

const RANGES = [
  { days: 7, label: 'آخر 7 أيام' },
  { days: 30, label: 'آخر 30 يومًا' },
  { days: 90, label: 'آخر 90 يومًا' },
];

const day = isoDay;
const platformName = (id: string) => PLATFORMS.find((p) => p.key === id)?.name.split(' ')[0] ?? (id === 'direct' ? 'بدون إعلان' : id);
const platformIcon = (id: string) => PLATFORMS.find((p) => p.key === id)?.icon;

/**
 * Performance per platform and campaign: orders, confirmed, delivered and refused, delivered
 * revenue, spend, cost per delivered order and return on spend. For cash on delivery the delivered
 * order is the real result, so the cost is counted on it.
 */
export function CampaignPerformanceCard(_: TrackingCardProps) {
  const [days, setDays] = useState(30);
  // undefined while loading, null when the read failed (never shown as a period without orders).
  const [rows, setRows] = useState<CampaignRow[] | null | undefined>(() => lastSeen<CampaignRow[]>('campaigns|30'));
  const [spend, setSpend] = useState({ platform: 'meta', campaign: '', amount: '' });
  const [saving, setSaving] = useState(false);
  // Only the latest request may answer: a slower answer for an older range is dropped.
  const ticket = useRef(0);

  const reload = useCallback(() => {
    const mine = ++ticket.current;
    // A range read before shows at once while it is read again.
    const known = lastSeen<CampaignRow[]>(`campaigns|${days}`);
    if (known) setRows(known);
    const to = new Date();
    const from = new Date(Date.now() - (days - 1) * 86400000);
    loadPerformance(day(from), day(to)).then(
      (list) => mine === ticket.current && setRows(remember(`campaigns|${days}`, list)),
      (e) => {
        if (mine !== ticket.current) return;
        setRows(null);
        notify.error('تعذّر تحميل أداء الحملات', { description: errorMessage(e) });
      },
    );
  }, [days]);
  useEffect(() => {
    reload();
    return () => {
      ticket.current++;
    };
  }, [reload]);

  const addSpend = async () => {
    // "0" is a real amount: it removes the saved spend; only an empty field is ignored.
    if (saving || spend.amount === '' || spend.amount === '.') return;
    const amount = Number(spend.amount);
    setSaving(true);
    try {
      if (await saveSpend(todayISO().slice(0, 7), spend.platform, spend.campaign.trim(), amount)) {
        setSpend((s) => ({ ...s, campaign: '', amount: '' }));
        reload();
      }
    } finally {
      setSaving(false);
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
      <div className="rounded-container border border-[#D4D4D4] overflow-hidden">
        <table className="even-cols w-full table-auto text-center text-xs border-collapse">
          <thead>
            <tr className="bg-[#F2F2F2] border-b border-[#D4D4D4] text-[11px] font-bold text-[#000000]">
              {head.map((h) => (
                <th key={h} className="py-2 px-1 leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D4D4D4]">
            {rows === undefined && (
              <tr>
                <td colSpan={head.length} className="py-6">
                  <span className="flex justify-center">
                    <DotsSpinner />
                  </span>
                </td>
              </tr>
            )}
            {rows === null && (
              <tr>
                <td colSpan={head.length} className="py-6 text-[#000000]">
                  تعذّر تحميل أداء الحملات.
                </td>
              </tr>
            )}
            {rows?.length === 0 && (
              <tr>
                <td colSpan={head.length} className="py-6 text-[#000000]">
                  لا توجد طلبات في هذه الفترة.
                </td>
              </tr>
            )}
            {rows?.map((r) => (
              <tr key={`${r.platform}|${r.campaign}`}>
                <td className="py-2 px-1">
                  <span className="inline-flex items-center gap-1 font-bold text-[#000000]">
                    {platformIcon(r.platform)}
                    {platformName(r.platform)}
                  </span>
                  {r.campaign && <span className="block text-[10px] text-[#000000]">{r.campaign}</span>}
                </td>
                <td className="font-bold">{r.orders}</td>
                <td>{r.confirmed}</td>
                <td className="font-bold text-[#000000]">{r.delivered}</td>
                <td className="text-[#000000]">{r.refused}</td>
                <td>{formatMoney(r.deliveredRevenue)}</td>
                <td>{r.spend ? formatMoney(r.spend) : '-'}</td>
                <td className="font-bold text-[#000000]">{r.costPerDelivered ? formatMoney(r.costPerDelivered) : '-'}</td>
                <td className="font-bold">{r.returnOnSpend ? `${r.returnOnSpend.toFixed(1)}x` : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {
        <div className="rounded-container border border-[#D4D4D4] p-3 space-y-2">
          <h3 className="text-xs font-bold text-[#000000]">إنفاق هذا الشهر</h3>
          <p className="text-[11px] text-[#000000]">اكتب ما أنفقته على المنصة أو على حملة بعينها (اسم الحملة كما في رابطها). الكتابة على نفس الحملة تستبدل المبلغ، و0 يحذفه.</p>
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
            <button
              type="button"
              onClick={addSpend}
              disabled={saving}
              className="motion-micro motion-press inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-control bg-[#1DB954] hover:bg-[#1ED760] text-[#000000] text-sm font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              حفظ الإنفاق
            </button>
          </div>
        </div>
      }
    </SettingsCard>
  );
}
