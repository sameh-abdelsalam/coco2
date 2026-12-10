import { useState } from 'react';
import { CalendarPlus, CalendarX, Play, Ban, ExternalLink } from 'lucide-react';
import { cn } from 'cn';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { EmptyTableRow } from '@/components/data-table/empty-table-row';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { TABLE_CARD } from '@/components/data-table/table-card';
import { StatusTabs } from '@/components/common/status-tabs';
import { TablePagination } from '@/components/common/table-pagination';
import { inputCls, integerDigits } from '@/components/common/form';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';
import { notify } from '@/lib/notify';
import { platformApi, type StoreRow } from './api';
import { useList } from './use-list';

type Tab = 'all' | 'paid' | 'unpaid' | 'suspended';
const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'paid', label: 'مشتركة' },
  { id: 'unpaid', label: 'غير مشتركة' },
  { id: 'suspended', label: 'موقوفة' },
];

type Action = { kind: 'suspend' | 'activate' | 'days' | 'end'; store: StoreRow };

const day = (iso: string) => formatCairoTime(iso, { dateStyle: 'medium' });
const actionBtn = 'motion-micro inline-flex items-center gap-1 px-2 py-1 rounded-control border text-[11px] cursor-pointer whitespace-nowrap';

/** Every store: its owner, subscription and last payment; stop, restart, add days, end the subscription. */
export function StoresPage() {
  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, failed, reload } = useList(platformApi.stores, tab, q, page);
  const [action, setAction] = useState<Action | null>(null);
  const [days, setDays] = useState('365');

  const run = async () => {
    if (!action) return;
    const { kind, store } = action;
    setAction(null);
    try {
      if (kind === 'suspend' || kind === 'activate') await platformApi.setStatus(store.id, kind === 'suspend' ? 'suspended' : 'active');
      if (kind === 'end') await platformApi.endSubscription(store.id);
      if (kind === 'days') {
        const n = Number(days);
        if (!(n >= 1 && n <= 3660)) return void notify.error('عدد أيام غير صحيح', { description: 'اكتب عدد أيام من 1 إلى 3660.' });
        await platformApi.addDays(store.id, n);
      }
      notify.success({ suspend: 'تم إيقاف المتجر', activate: 'تم تشغيل المتجر', days: 'تمت إضافة الأيام إلى الاشتراك', end: 'تم إنهاء الاشتراك' }[kind], {
        description: store.name,
      });
      reload();
    } catch (e) {
      notify.error('تعذر تنفيذ الإجراء', { description: e instanceof Error ? e.message : '' });
    }
  };

  const rows = data?.data ?? [];
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 30)));

  return (
    <div className="space-y-3">
      <DataTableToolbar search={q} onSearchChange={(v) => (setQ(v), setPage(1))} searchPlaceholder="ابحث باسم المتجر أو رابطه أو بريد المالك" />
      <StatusTabs tabs={TABS.map((t) => ({ ...t, count: data?.counts[t.id] ?? 0 }))} value={tab} onChange={(t) => (setTab(t), setPage(1))} />
      <div className={TABLE_CARD}>
        <table className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[#EAF7F0] border-b border-[#A8A8A8] text-[#333333] text-xs font-medium">
              {['المتجر', 'المالك', 'تاريخ الإنشاء', 'الاشتراك', 'آخر دفعة', 'الحالة', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-medium leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C8C8C8] text-xs">
            {!data || rows.length === 0 ? (
              <EmptyTableRow colSpan={7} loading={!data && !failed} failed={failed} filtered={!!q || tab !== 'all'} empty="لا توجد متاجر بعد." noMatch="لا توجد متاجر مطابقة." />
            ) : (
              rows.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 px-1.5">
                    <div className="font-medium text-[#333333]">{s.name}</div>
                    <a
                      href={`https://${s.slug}.${window.location.host.replace(/^dashboard\./, '')}/`}
                      target="_blank"
                      rel="noreferrer"
                      dir="ltr"
                      className="inline-flex items-center gap-1 text-[11px] text-[#0B5E3B] hover:text-[#0F9D58]"
                    >
                      {s.slug}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </td>
                  <td className="py-2.5 px-1.5">
                    <div>{s.ownerName}</div>
                    <div dir="ltr" className="text-[11px] text-[#737373]">
                      {s.ownerEmail}
                    </div>
                  </td>
                  <td className="py-2.5 px-1.5 tabular-nums">{day(s.createdAt)}</td>
                  <td className="py-2.5 px-1.5">
                    {s.subscribed ? (
                      <span className="text-[#15803D]">ساري حتى {day(s.paidUntil!)}</span>
                    ) : s.paidUntil ? (
                      <span className="text-amber-800">
                        انتهى في {day(s.paidUntil)}
                        {/* Stopped 3 days, then closed until a payment (owner 2026-12-11). */}
                        <span className="block text-[11px]">{Date.now() - new Date(s.paidUntil).getTime() < 3 * 86_400_000 ? 'المتجر متوقف' : 'المتجر مغلق'}</span>
                      </span>
                    ) : (
                      <span className="text-[#737373]">لا يوجد</span>
                    )}
                  </td>
                  <td className="py-2.5 px-1.5">
                    {s.lastPaidAt ? (
                      <>
                        <div className="tabular-nums">{formatMoney(s.lastAmount ?? 0)}</div>
                        <div className="text-[11px] text-[#737373]">
                          {day(s.lastPaidAt)} {s.lastMethod && `· ${s.lastMethod}`}
                        </div>
                      </>
                    ) : (
                      <span className="text-[#737373]">لا يوجد</span>
                    )}
                  </td>
                  <td className="py-2.5 px-1.5">
                    <span
                      className={cn(
                        'inline-block px-2 py-0.5 rounded-control text-[11px] font-medium',
                        s.status === 'suspended' ? 'bg-rose-50 text-rose-700' : 'bg-[#DCFCE7] text-[#15803D]',
                      )}
                    >
                      {s.status === 'suspended' ? 'موقوف' : s.status === 'maintenance' ? 'صيانة' : 'يعمل'}
                    </span>
                  </td>
                  <td className="py-2.5 px-1.5">
                    <div className="flex flex-wrap justify-center gap-1">
                      {s.status === 'suspended' ? (
                        <button
                          type="button"
                          onClick={() => setAction({ kind: 'activate', store: s })}
                          className={cn(actionBtn, 'border-[#0F9D58]/40 bg-[#EAF7F0] text-[#0B5E3B]')}
                        >
                          <Play className="w-3.5 h-3.5" />
                          تشغيل
                        </button>
                      ) : (
                        <button type="button" onClick={() => setAction({ kind: 'suspend', store: s })} className={cn(actionBtn, 'border-rose-300 bg-rose-50 text-rose-700')}>
                          <Ban className="w-3.5 h-3.5" />
                          إيقاف
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => (setDays('365'), setAction({ kind: 'days', store: s }))}
                        className={cn(actionBtn, 'border-[#C8C8C8] bg-white text-[#333333]')}
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        إضافة أيام
                      </button>
                      {s.subscribed && (
                        <button type="button" onClick={() => setAction({ kind: 'end', store: s })} className={cn(actionBtn, 'border-[#C8C8C8] bg-white text-[#333333]')}>
                          <CalendarX className="w-3.5 h-3.5" />
                          إنهاء الاشتراك
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <TablePagination
          page={page}
          totalPages={totalPages}
          onPage={setPage}
          shown={rows.length}
          total={data?.total ?? 0}
          noun="متجر"
          summaryClassName="text-center sm:text-right"
        />
      </div>

      <ConfirmDialog
        open={action !== null}
        doneMessage={false}
        destructive={action?.kind === 'suspend' || action?.kind === 'end'}
        title={action ? { suspend: 'إيقاف المتجر', activate: 'تشغيل المتجر', days: 'إضافة أيام إلى الاشتراك', end: 'إنهاء الاشتراك' }[action.kind] + `: ${action.store.name}` : ''}
        confirmLabel={action ? { suspend: 'إيقاف', activate: 'تشغيل', days: 'إضافة', end: 'إنهاء الاشتراك' }[action.kind] : ''}
        description={
          action?.kind === 'days' ? (
            <div className="space-y-2">
              <p>تُضاف الأيام بعد نهاية الاشتراك الحالي، أو من اليوم إذا لم يكن ساريًا.</p>
              <input
                inputMode="numeric"
                dir="ltr"
                aria-label="عدد الأيام"
                value={days}
                onChange={(e) => setDays(integerDigits(e.target.value).slice(0, 4))}
                className={cn(inputCls, 'max-w-40 tabular-nums')}
              />
            </div>
          ) : action?.kind === 'suspend' ? (
            'لن يستطيع صاحب المتجر وفريقه تسجيل الدخول، ويتوقف المتجر عن استقبال الزوار والطلبات حتى يُشغَّل مرة أخرى. لا تُحذف أي بيانات.'
          ) : action?.kind === 'activate' ? (
            'يعود صاحب المتجر وفريقه إلى لوحة التحكم، ويعود المتجر إلى استقبال الطلبات.'
          ) : (
            'ينتهي الاشتراك الآن دون أي استرداد للمبلغ.'
          )
        }
        onConfirm={run}
        onCancel={() => setAction(null)}
      />
    </div>
  );
}
