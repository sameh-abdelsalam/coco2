import { Fragment, useState } from 'react';
import { CalendarPlus, Play, Ban, ExternalLink, ShieldBan, ShieldCheck } from 'lucide-react';
import { cn } from 'cn';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { EmptyTableRow } from '@/components/data-table/empty-table-row';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { TABLE_CARD } from '@/components/data-table/table-card';
import { AccordionRow, useRowAccordion } from '@/components/data-table';
import { AccordionCell, DETAILS_ROW, rowClass } from '@/components/common/ModulePage';
import { StatusTabs } from '@/components/common/status-tabs';
import { TablePagination } from '@/components/common/table-pagination';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';
import { notify } from '@/lib/notify';
import { platformApi, type StoreRow } from './api';
import { useList, usePlatformLive } from './use-list';
import { StoreDetailsPanel, type StorePanel } from './StoreDetailsPanel';

type Tab = 'all' | 'paid' | 'unpaid' | 'suspended';
const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'paid', label: 'مشتركة' },
  { id: 'unpaid', label: 'غير مشتركة' },
  { id: 'suspended', label: 'موقوفة' },
];

type Action = { kind: 'activate' | 'subscribe' | 'end' | 'block' | 'unblock'; store: StoreRow };
type PlanId = '3m' | '6m' | '9m';

// The plans the platform can turn on for a store (billing plans: paid months plus gift months).
const PLANS: { id: PlanId; label: string }[] = [
  { id: '3m', label: '3 شهور' },
  { id: '6m', label: '6 شهور + شهر هدية' },
  { id: '9m', label: '9 شهور + 3 شهور هدية' },
];

const day = (iso: string) => formatCairoTime(iso, { dateStyle: 'medium' });
const actionBtn = 'motion-micro inline-flex items-center gap-1 px-2 py-1 rounded-control border text-[11px] cursor-pointer whitespace-nowrap';

/** Every store: its owner, subscription and last payment; turn a plan on, or stop it (ends the subscription). */
export function StoresPage() {
  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, failed, reload } = useList(platformApi.stores, tab, q, page);
  const [action, setAction] = useState<Action | null>(null);
  const [plan, setPlan] = useState<PlanId>('9m');
  const acc = useRowAccordion<StorePanel>();
  const live = usePlatformLive();

  const run = async () => {
    if (!action) return;
    const { kind, store } = action;
    setAction(null);
    try {
      // Only a store stopped the old way (status suspended) is restarted; stopping now ends the subscription.
      if (kind === 'activate') await platformApi.setStatus(store.id, 'active');
      if (kind === 'end') await platformApi.endSubscription(store.id);
      if (kind === 'subscribe') await platformApi.activate(store.id, plan);
      if (kind === 'block') await platformApi.block(store.id);
      if (kind === 'unblock') await platformApi.unblock(store.id);
      notify.success({ activate: 'تم تشغيل المتجر', subscribe: 'تم تفعيل الاشتراك', block: 'تم حظر المتجر', unblock: 'تم فك حظر المتجر', end: 'تم إيقاف المتجر' }[kind], {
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
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-medium">
              {['المتجر', 'المالك', 'تاريخ الإنشاء', 'الاشتراك', 'آخر دفعة', 'الحالة', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-medium leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {!data || rows.length === 0 ? (
              <EmptyTableRow colSpan={7} loading={!data && !failed} failed={failed} filtered={!!q || tab !== 'all'} empty="لا توجد متاجر بعد." noMatch="لا توجد متاجر مطابقة." />
            ) : (
              rows.map((s) => (
                <Fragment key={s.id}>
                  <tr className={rowClass(false, acc.isOpen(s.id), '')}>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(s.id, 'store')} onClick={() => acc.toggle(s.id, 'store')} title="بيانات المتجر">
                        <span className="font-medium text-[var(--c-text)]">{s.name}</span>
                      </AccordionCell>
                      <a
                        href={`https://${s.slug}.${window.location.host.replace(/^dashboard\./, '')}/`}
                        target="_blank"
                        rel="noreferrer"
                        dir="ltr"
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--c-brand)] hover:text-[var(--c-brand)]"
                      >
                        {s.slug}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(s.id, 'team')} onClick={() => acc.toggle(s.id, 'team')} title="الفريق والأجهزة">
                        {s.ownerName}
                      </AccordionCell>
                      <div dir="ltr" className="text-[11px] text-[var(--c-muted)]">
                        {s.ownerEmail}
                      </div>
                    </td>
                    <td className="py-2.5 px-1.5 tabular-nums">{day(s.createdAt)}</td>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(s.id, 'payments')} onClick={() => acc.toggle(s.id, 'payments')} title="سجل الدفعات">
                        {s.subscribed ? (
                          <span className="text-[var(--c-brand)]">
                            ساري حتى {day(s.paidUntil!)}
                            <span className="block text-[11px]">{s.trial ? 'الأسبوع المجاني' : (PLANS.find((p) => p.id === s.lastPlan)?.label ?? 'تفعيل من المنصة')}</span>
                          </span>
                        ) : s.paidUntil ? (
                          <span className="text-amber-800">
                            انتهى في {day(s.paidUntil)}
                            {/* Stopped 3 days, then closed until a payment (owner 2026-12-11). */}
                            <span className="block text-[11px]">{Date.now() - new Date(s.paidUntil).getTime() < 3 * 86_400_000 ? 'المتجر متوقف' : 'المتجر مغلق'}</span>
                          </span>
                        ) : (
                          <span className="text-[var(--c-muted)]">لا يوجد</span>
                        )}
                      </AccordionCell>
                    </td>
                    <td className="py-2.5 px-1.5">
                      {s.lastPaidAt ? (
                        <>
                          <div className="tabular-nums">{formatMoney(s.lastAmount ?? 0)}</div>
                          <div className="text-[11px] text-[var(--c-muted)]">
                            {day(s.lastPaidAt)} {s.lastMethod && `· ${s.lastMethod}`}
                          </div>
                        </>
                      ) : (
                        <span className="text-[var(--c-muted)]">لا يوجد</span>
                      )}
                    </td>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(s.id, 'log')} onClick={() => acc.toggle(s.id, 'log')} title="سجل الإجراءات">
                        <span
                          className={cn(
                            'inline-block px-2 py-0.5 rounded-control text-[11px] font-medium',
                            s.status === 'blocked' || s.status === 'suspended' || !s.subscribed ? 'bg-rose-50 text-rose-700' : 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]',
                          )}
                        >
                          {s.status === 'blocked' ? 'محظور' : s.status === 'suspended' || !s.subscribed ? 'متوقف' : s.status === 'maintenance' ? 'صيانة' : 'يعمل'}
                        </span>
                      </AccordionCell>
                    </td>
                    <td className="py-2.5 px-1.5">
                      <div className="flex flex-wrap justify-center gap-1">
                        {s.status === 'suspended' ? (
                          <button
                            type="button"
                            onClick={() => setAction({ kind: 'activate', store: s })}
                            className={cn(actionBtn, 'border-[var(--c-brand)]/40 bg-[var(--c-brand-soft)] text-[var(--c-brand)]')}
                          >
                            <Play className="w-3.5 h-3.5" />
                            تشغيل
                          </button>
                        ) : (
                          // Stopping is ending the subscription now (owner 2026-12-11): the same lock, close and delete.
                          s.subscribed &&
                          s.status !== 'blocked' && (
                            <button type="button" onClick={() => setAction({ kind: 'end', store: s })} className={cn(actionBtn, 'border-rose-300 bg-rose-50 text-rose-700')}>
                              <Ban className="w-3.5 h-3.5" />
                              إيقاف
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          onClick={() => (setPlan('9m'), setAction({ kind: 'subscribe', store: s }))}
                          className={cn(actionBtn, 'border-[var(--c-line)] bg-[var(--c-surface)] text-[var(--c-text)]')}
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          تفعيل اشتراك
                        </button>
                        {s.status === 'blocked' ? (
                          <button
                            type="button"
                            onClick={() => setAction({ kind: 'unblock', store: s })}
                            className={cn(actionBtn, 'border-[var(--c-brand)]/40 bg-[var(--c-brand-soft)] text-[var(--c-brand)]')}
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            فك الحظر
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setAction({ kind: 'block', store: s })}
                            className={cn(actionBtn, 'border-rose-300 bg-[var(--c-surface)] text-rose-700')}
                          >
                            <ShieldBan className="w-3.5 h-3.5" />
                            حظر
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  <AccordionRow open={acc.isOpen(s.id)} colSpan={7} className={DETAILS_ROW}>
                    <div className="w-0 min-w-full">{acc.open?.id === s.id && <StoreDetailsPanel id={s.id} panel={acc.open.panel} tick={live} />}</div>
                  </AccordionRow>
                </Fragment>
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
        destructive={action?.kind === 'end' || action?.kind === 'block'}
        title={
          action
            ? { activate: 'تشغيل المتجر', subscribe: 'تفعيل اشتراك', block: 'حظر المتجر نهائيًا', unblock: 'فك حظر المتجر', end: 'إيقاف المتجر' }[action.kind] +
              `: ${action.store.name}`
            : ''
        }
        confirmLabel={action ? { activate: 'تشغيل', subscribe: 'تفعيل', block: 'حظر', unblock: 'فك الحظر', end: 'إيقاف' }[action.kind] : ''}
        description={
          action?.kind === 'subscribe' ? (
            <div className="space-y-2">
              <p>{subscribeNote(action.store.status)}</p>
              <div role="radiogroup" aria-label="خطة الاشتراك" className="space-y-1.5">
                {PLANS.map((p) => (
                  <label
                    key={p.id}
                    className={cn(
                      'motion-micro flex items-center gap-2 px-3 py-2 rounded-control border cursor-pointer text-sm',
                      plan === p.id ? 'border-[var(--c-brand)] bg-[var(--c-brand-soft)] text-[var(--c-brand)]' : 'border-[var(--c-line)] text-[var(--c-text)]',
                    )}
                  >
                    <input type="radio" name="plan" checked={plan === p.id} onChange={() => setPlan(p.id)} className="accent-[var(--c-brand)]" />
                    {p.label}
                  </label>
                ))}
              </div>
            </div>
          ) : action?.kind === 'block' ? (
            'يُغلق المتجر نهائيًا ولا يعود بالدفع، ويخرج فريقه من لوحة التحكم، ولا يستطيع رقم صاحبه أو بريده أو أي جهاز فُتح عليه الحساب إنشاء متجر جديد. تُحذف بيانات المتجر بعد 30 يومًا ما لم يُفك الحظر.'
          ) : action?.kind === 'unblock' ? (
            'يعود المتجر كما كان حسب اشتراكه، ويُرفع المنع عن رقم صاحبه وبريده وأجهزته.'
          ) : action?.kind === 'activate' ? (
            action.store.subscribed ? (
              'يعود صاحب المتجر وفريقه إلى لوحة التحكم، ويعود المتجر إلى استقبال الطلبات.'
            ) : (
              'يعود صاحب المتجر إلى صفحة الاشتراك فقط، لأن اشتراكه منتهٍ؛ لا يستقبل المتجر الطلبات حتى يُفعَّل اشتراك.'
            )
          ) : (
            'يتوقف المتجر الآن كما عند انتهاء الاشتراك، دون استرداد للمبلغ: تُقفل لوحة التحكم عدا صفحة الاشتراك ويتوقف استقبال الطلبات، ويُغلق المتجر بعد 3 أيام، وتُحذف بياناته بعد 30 يومًا من الإغلاق (90 يومًا إذا دفع من قبل). يعود المتجر بدفع الاشتراك أو بتفعيل باقة.'
          )
        }
        onConfirm={run}
        onCancel={() => setAction(null)}
      />
    </div>
  );
}

/** What activating a plan does to this store: it only extends the paid period (the server does
 * not unblock or restart a store), so a blocked or stopped store stays as it is. */
export function subscribeNote(status: string): string {
  if (status === 'blocked') return 'تُضاف مدة الباقة إلى الاشتراك فقط، ويبقى المتجر محظورًا حتى يُفك الحظر.';
  if (status === 'suspended') return 'تُضاف مدة الباقة إلى الاشتراك فقط، ويبقى المتجر متوقفًا حتى يُشغَّل.';
  return 'تبدأ المدة بعد نهاية الاشتراك الحالي، أو من اليوم إذا كان المتجر متوقفًا، ويعود المتجر للعمل فورًا.';
}
