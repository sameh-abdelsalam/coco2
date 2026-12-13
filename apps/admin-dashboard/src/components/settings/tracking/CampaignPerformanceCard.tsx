import { isoDay, todayISO } from '@/lib/order-dates';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, ChartColumn, Plus, Wallet } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { FloatingRangeCalendar, sideLabel } from '@/components/ui/floating-range-calendar';
import { Card, CardTable } from '@/components/ui/card';
import { Field, UnitInput, chipCls, inputCls } from '@/components/common/form';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { loadPerformance, saveSpend, type CampaignRow } from '@/lib/api/ads-api';
import { errorMessage } from '@/lib/api/client';
import { formatMoney } from '@/lib/money';
import { notify } from '@/lib/notify';
import { PLATFORMS, type TrackingCardProps } from './tracking-config';
import { lastSeen, remember } from '@/lib/last-seen';
import { useLiveTickEvery } from '@/lib/live-areas';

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
export function CampaignPerformanceCard({ reloadKey = 0 }: TrackingCardProps & { reloadKey?: number }) {
  const [days, setDays] = useState(30);
  // A chosen «من» and «إلى» replaces the preset (days 0).
  const [range, setRange] = useState<DateRange>();
  // undefined while loading, null when the read failed (never shown as a period without orders).
  const [rows, setRows] = useState<CampaignRow[] | null | undefined>(() => lastSeen<CampaignRow[]>('campaigns|30'));
  // Only the latest request may answer: a slower answer for an older range is dropped.
  const ticket = useRef(0);

  // Orders and ad spend move the figures: read again at most every 10 s (a heavy read).
  const tick = useLiveTickEvery(10_000, ['orders', 'ads']);
  const reload = useCallback(() => {
    const mine = ++ticket.current;
    // A range read before shows at once while it is read again.
    const custom = days === 0 && range?.from ? range : undefined;
    const from = custom?.from ?? new Date(Date.now() - (days - 1) * 86400000);
    const to = custom ? (custom.to ?? from) : new Date();
    const key = `campaigns|${custom ? `${day(from)}_${day(to)}` : days}`;
    const known = lastSeen<CampaignRow[]>(key);
    if (known) setRows(known);
    loadPerformance(day(from), day(to)).then(
      (list) => mine === ticket.current && setRows(remember(key, list)),
      (e) => {
        if (mine !== ticket.current) return;
        setRows(null);
        notify.error('تعذّر تحميل أداء الحملات', { description: errorMessage(e) });
      },
    );
  }, [days, range]);
  // `reloadKey` changes when the spend card saves, so the figures here follow it at once.
  useEffect(() => {
    reload();
    return () => {
      ticket.current++;
    };
  }, [reload, reloadKey, tick]);

  const head = ['المنصة والحملة', 'الطلبات', 'المؤكد', 'المُسلَّم', 'المرفوض', 'إيراد المُسلَّم', 'الإنفاق', 'تكلفة المُسلَّم', 'العائد'];
  return (
    <Card icon={ChartColumn} title="أداء الحملات" description="الطلب المُسلَّم هو النتيجة الحقيقية للدفع عند الاستلام، لذلك تُحسب التكلفة والعائد عليه وليس على كل طلب جديد.">
      <div className="flex flex-wrap gap-1.5">
        {RANGES.map((r) => (
          <button key={r.days} type="button" onClick={() => setDays(r.days)} className={chipCls(days === r.days)}>
            {r.label}
          </button>
        ))}
        <FloatingRangeCalendar
          value={days === 0 ? range : undefined}
          onApply={(r) => {
            setRange(r);
            setDays(0);
          }}
        >
          {(side, d) => (
            <button type="button" className={chipCls(days === 0)}>
              <CalendarDays className="w-3.5 h-3.5" />
              {sideLabel(side, d)}
            </button>
          )}
        </FloatingRangeCalendar>
      </div>
      <CardTable>
        <table className="even-cols w-full table-auto text-center text-xs border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[11px] font-bold text-[var(--c-text-2)]">
              {head.map((h) => (
                <th key={h} className="py-2 px-1 leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)]">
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
                <td colSpan={head.length} className="py-6 text-rose-700">
                  تعذّر تحميل أداء الحملات.
                </td>
              </tr>
            )}
            {rows?.length === 0 && (
              <tr>
                <td colSpan={head.length} className="py-6 text-[var(--c-muted)]">
                  لا توجد طلبات في هذه الفترة.
                </td>
              </tr>
            )}
            {rows?.map((r) => (
              <tr key={`${r.platform}|${r.campaign}`}>
                <td className="py-2 px-1">
                  <span className="inline-flex items-center gap-1 font-bold text-[var(--c-text)]">
                    {platformIcon(r.platform)}
                    {platformName(r.platform)}
                  </span>
                  {r.campaign && <span className="block text-[10px] text-[var(--c-muted)]">{r.campaign}</span>}
                </td>
                <td className="font-bold">{r.orders}</td>
                <td>{r.confirmed}</td>
                <td className="font-bold text-[var(--c-brand)]">{r.delivered}</td>
                <td className="text-rose-700">{r.refused}</td>
                <td>{formatMoney(r.deliveredRevenue)}</td>
                <td>
                  {r.needsRate ? <span className="text-[var(--c-muted)]">يلزم سعر التحويل</span> : r.spend ? formatMoney(r.spend) : '-'}
                  {r.spendFromMeta && <span className="block text-[10px] text-[var(--c-muted)]">من Meta{r.clicks ? ` - ${r.clicks.toLocaleString('en-US')} نقرة` : ''}</span>}
                </td>
                <td className="font-bold text-[var(--c-brand)]">{r.costPerDelivered ? formatMoney(r.costPerDelivered) : '-'}</td>
                <td className="font-bold">{r.returnOnSpend ? `${r.returnOnSpend.toFixed(1)}x` : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardTable>
    </Card>
  );
}

/**
 * Its own card (owner, 2026-12-04: one job per card): writing in what was spent this month is a
 * different job from reading the campaign figures above it. Saving calls `onSaved`, so the
 * performance card reads its figures again and the new spend shows in them at once.
 */
export function CampaignSpendCard({ onSaved }: { onSaved: () => void }) {
  const [spend, setSpend] = useState({ platform: 'meta', campaign: '', amount: '' });
  const [saving, setSaving] = useState(false);

  const addSpend = async () => {
    // "0" is a real amount: it removes the saved spend; only an empty field is ignored.
    if (saving || spend.amount === '' || spend.amount === '.') return;
    const amount = Number(spend.amount);
    setSaving(true);
    try {
      if (await saveSpend(todayISO().slice(0, 7), spend.platform, spend.campaign.trim(), amount)) {
        setSpend((s) => ({ ...s, campaign: '', amount: '' }));
        onSaved();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      icon={Wallet}
      title="إنفاق هذا الشهر"
      description="اكتب ما أنفقته على المنصة أو على حملة بعينها (اسم الحملة كما في رابطها)، ليُحسب العائد في جدول أداء الحملات. الكتابة على نفس الحملة تستبدل المبلغ، و0 يحذفه."
    >
      <div className="space-y-2">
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
            className="motion-micro motion-press inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-control bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] text-sm font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            حفظ الإنفاق
          </button>
        </div>
      </div>
    </Card>
  );
}
