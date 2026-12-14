import { Fragment, useState } from 'react';
import { CalendarPlus, CirclePause, ExternalLink, Play, ShieldBan, ShieldCheck, type LucideIcon } from 'lucide-react';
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
/** A name on one line: a long one is cut, and shown whole on hover and in the row's details. */
const ONE_LINE = 'inline-block max-w-32 2xl:max-w-52 truncate align-middle';

/** The store's state in one word. Not paid: stopped for 3 days, then closed until a payment (owner 2026-12-11). */
export function storeState(s: Pick<StoreRow, 'status' | 'subscribed' | 'paidUntil'>, now = Date.now()): string {
  if (s.status === 'blocked') return 'محظور';
  if (s.status === 'suspended') return 'متوقف';
  if (!s.subscribed) return s.paidUntil && now - new Date(s.paidUntil).getTime() >= 3 * 86_400_000 ? 'مغلق' : 'متوقف';
  return s.status === 'maintenance' ? 'صيانة' : 'يعمل';
}

const ACTION_TONES = {
  brand: 'border-[var(--c-brand)]/40 bg-[var(--c-brand-soft)] text-[var(--c-brand)]',
  plain: 'border-[var(--c-line-strong)] bg-[var(--c-surface)] text-[var(--c-text)]',
  danger: 'border-rose-300 bg-[var(--c-surface)] text-rose-700',
};

/** A row action as an icon, like every table; its name shows on hover and the action always confirms. */
function RowAction({ icon: Icon, label, store, tone, onClick }: { icon: LucideIcon; label: string; store: string; tone: keyof typeof ACTION_TONES; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={`${label}: ${store}`}
      className={cn('motion-micro p-1.5 rounded-icon border cursor-pointer shrink-0', ACTION_TONES[tone])}
    >
      <Icon className="w-3.5 h-3.5" />
    </button>
  );
}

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
                <th key={h} className="py-3 px-1.5 text-center font-medium leading-tight xl:whitespace-nowrap">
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
                  <tr className={cn(rowClass(false, acc.isOpen(s.id), ''), 'xl:whitespace-nowrap')}>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(s.id, 'store')} onClick={() => acc.toggle(s.id, 'store')} title="بيانات المتجر">
                        <span className={cn(ONE_LINE, 'font-medium text-[var(--c-text)]')} title={s.name}>
                          {s.name}
                        </span>
                      </AccordionCell>
                      <a
                        href={`https://${s.slug}.${window.location.host.replace(/^dashboard\./, '')}/`}
                        target="_blank"
                        rel="noreferrer"
                        title={`فتح المتجر: ${s.slug}`}
                        aria-label={`فتح متجر ${s.name}`}
                        className="motion-micro inline-flex p-1 align-middle text-[var(--c-brand)]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </td>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(s.id, 'team')} onClick={() => acc.toggle(s.id, 'team')} title="الفريق والأجهزة">
                        <span className={ONE_LINE} title={`${s.ownerName} - ${s.ownerEmail}`}>
                          {s.ownerName}
                        </span>
                      </AccordionCell>
                    </td>
                    <td className="py-2.5 px-1.5 tabular-nums">{day(s.createdAt)}</td>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(s.id, 'payments')} onClick={() => acc.toggle(s.id, 'payments')} title="سجل الدفعات">
                        {s.subscribed ? (
                          <span className="text-[var(--c-brand)]">
                            {s.trial ? 'مجاني حتى' : 'حتى'} {day(s.paidUntil!)}
                          </span>
                        ) : s.paidUntil ? (
                          <span className="text-amber-800">انتهى {day(s.paidUntil)}</span>
                        ) : (
                          <span className="text-[var(--c-muted)]">لا يوجد</span>
                        )}
                      </AccordionCell>
                    </td>
                    <td className="py-2.5 px-1.5">
                      {s.lastPaidAt ? (
                        <span className="tabular-nums" title={[day(s.lastPaidAt), s.lastMethod].filter(Boolean).join(' - ')}>
                          {formatMoney(s.lastAmount ?? 0)}
                        </span>
                      ) : (
                        <span className="text-[var(--c-muted)]">لا يوجد</span>
                      )}
                    </td>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(s.id, 'log')} onClick={() => acc.toggle(s.id, 'log')} title="سجل الإجراءات">
                        <span
                          className={cn(
                            'inline-block whitespace-nowrap px-2 py-0.5 rounded-control text-[11px] font-medium',
                            s.status === 'blocked' || s.status === 'suspended' || !s.subscribed ? 'bg-rose-50 text-rose-700' : 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]',
                          )}
                        >
                          {storeState(s)}
                        </span>
                      </AccordionCell>
                    </td>
                    <td className="py-2.5 px-1.5">
                      <div className="inline-flex items-center justify-center gap-1">
                        {s.status === 'suspended' ? (
                          <RowAction icon={Play} label="تشغيل" store={s.name} tone="brand" onClick={() => setAction({ kind: 'activate', store: s })} />
                        ) : (
                          // Stopping is ending the subscription now (owner 2026-12-11): the same lock, close and delete.
                          s.subscribed &&
                          s.status !== 'blocked' && <RowAction icon={CirclePause} label="إيقاف" store={s.name} tone="danger" onClick={() => setAction({ kind: 'end', store: s })} />
                        )}
                        <RowAction
                          icon={CalendarPlus}
                          label="تفعيل اشتراك"
                          store={s.name}
                          tone="plain"
                          onClick={() => (setPlan('9m'), setAction({ kind: 'subscribe', store: s }))}
                        />
                        {s.status === 'blocked' ? (
                          <RowAction icon={ShieldCheck} label="فك الحظر" store={s.name} tone="brand" onClick={() => setAction({ kind: 'unblock', store: s })} />
                        ) : (
                          <RowAction icon={ShieldBan} label="حظر" store={s.name} tone="danger" onClick={() => setAction({ kind: 'block', store: s })} />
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
