import { Fragment, useRef, useState } from 'react';
import { CalendarPlus, CirclePause, Gift, Play, ShieldBan, ShieldCheck, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { EmptyTableRow } from '@/components/data-table/empty-table-row';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { TABLE_CARD } from '@/components/data-table/table-card';
import { DataTable, AccordionRow, useRowAccordion } from '@/components/data-table';
import { AccordionCell, DETAILS_ROW, rowClass } from '@/components/common/ModulePage';
import { StatusTabs } from '@/components/common/status-tabs';
import { TablePagination } from '@/components/common/table-pagination';
import { formatMoney } from '@/lib/money';
import { Input } from '@/components/ui/input';
import { chipCls, integerDigits } from '@/components/common/form';
import { formatCairoTime } from '@/lib/order-dates';
import { formatTwoPartName } from '@/lib/names';
import { notify } from '@/lib/notify';
import { PERIOD_NAME, platformApi, type StoreRow } from './api';
import { useList } from './use-list';
import { ONE_LINE_ROW, OpenLink, RowAction, shortStoreName, storeUrl } from './cells';
import { StoreDetailsPanel, type StorePanel } from './StoreDetailsPanel';

type Tab = 'all' | 'paid' | 'trial' | 'unpaid' | 'suspended';
const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'paid', label: 'مشتركة' },
  { id: 'trial', label: 'تجربة مجانية' },
  { id: 'unpaid', label: 'غير مشتركة' },
  { id: 'suspended', label: 'موقوفة' },
];

type Action = { kind: 'activate' | 'subscribe' | 'trial' | 'stop' | 'block' | 'unblock' | 'delete'; store: StoreRow };
type PlanId = '3m' | '6m' | '9m';

// The plans the platform can turn on for a store (billing plans: paid months plus gift months).
const PLANS: { id: PlanId; label: string }[] = [
  { id: '3m', label: '3 شهور' },
  { id: '6m', label: '6 شهور + شهر هدية' },
  { id: '9m', label: '9 شهور + 3 شهور هدية' },
];

const day = (iso: string) => formatCairoTime(iso, { dateStyle: 'medium' });

/** The store's state in one word: stopped is the platform's doing; not paid is ended for 3 days, then closed until a payment. */
export function storeState(s: Pick<StoreRow, 'status' | 'subscribed' | 'paidUntil'>, now = Date.now()): string {
  if (s.status === 'blocked') return 'محظور';
  if (s.status === 'suspended') return 'متوقف';
  if (!s.subscribed) return s.paidUntil && now - new Date(s.paidUntil).getTime() >= 3 * 86_400_000 ? 'مغلق' : 'منتهي';
  return s.status === 'maintenance' ? 'صيانة' : 'يعمل';
}

/** Every store: its owner, subscription and last payment; stop or restart it, turn a plan on, or block it. */
export function StoresPage() {
  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, failed, reload } = useList(platformApi.stores, tab, q, page);
  const [action, setAction] = useState<Action | null>(null);
  const [plan, setPlan] = useState<PlanId>('9m');
  // The free trial: 7 days unless changed; minutes to try the end quickly (owner 2026-12-14).
  const [trial, setTrial] = useState<{ amount: string; unit: 'days' | 'minutes' }>({ amount: '7', unit: 'days' });
  const acc = useRowAccordion<StorePanel>();

  // The dialog closes before the write lands, so a second confirm could send the same
  // activation or trial again while the first is on its way: one action at a time.
  const running = useRef(false);
  const run = async () => {
    if (!action || running.current) return;
    const { kind, store } = action;
    if (kind === 'trial' && !(Number(trial.amount) >= 1)) return notify.error('اكتب مدة صحيحة للتجربة المجانية');
    running.current = true;
    setAction(null);
    try {
      // Stopping never touches the subscription: the store returns as it was (owner 2026-12-14).
      if (kind === 'activate') await platformApi.setStatus(store.id, 'active');
      if (kind === 'stop') await platformApi.setStatus(store.id, 'suspended');
      if (kind === 'subscribe') await platformApi.activate(store.id, plan);
      if (kind === 'trial') await platformApi.trial(store.id, Number(trial.amount), trial.unit);
      if (kind === 'delete') await platformApi.remove(store.id);
      if (kind === 'block') await platformApi.block(store.id);
      if (kind === 'unblock') await platformApi.unblock(store.id);
      notify.success(
        {
          activate: 'تم تفعيل المتجر',
          subscribe: 'تم تفعيل الاشتراك',
          trial: 'تم تفعيل التجربة المجانية',
          delete: 'تم حذف المتجر',
          block: 'تم حظر المتجر',
          unblock: 'تم فك حظر المتجر',
          stop: 'تم إيقاف المتجر',
        }[kind],
        {
          description: store.name,
        },
      );
    } catch (e) {
      notify.error('تعذر تنفيذ الإجراء', { description: e instanceof Error ? e.message : '' });
    } finally {
      running.current = false;
      reload(); // after a failure too: the answer may be lost while the write landed
    }
  };

  const rows = data?.data ?? [];
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 30)));

  return (
    <div className="space-y-3">
      <DataTableToolbar search={q} onSearchChange={(v) => (setQ(v), setPage(1))} searchPlaceholder="ابحث باسم المتجر أو رابطه أو بريد المالك" />
      <StatusTabs tabs={TABS.map((t) => ({ ...t, count: data?.counts[t.id] ?? 0 }))} value={tab} onChange={(t) => (setTab(t), setPage(1))} />
      <div className={TABLE_CARD}>
        <DataTable className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className={cn(ONE_LINE_ROW, 'bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-medium')}>
              {['المتجر', 'المالك', 'تاريخ الإنشاء', 'الاشتراك', 'آخر دفعة', 'الحالة', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-medium leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {!data || rows.length === 0 ? (
              <EmptyTableRow
                colSpan={7}
                loading={!data && !failed}
                failed={failed}
                onRetry={reload}
                filtered={!!q || tab !== 'all'}
                empty="لا توجد متاجر بعد."
                noMatch="لا توجد متاجر مطابقة."
              />
            ) : (
              rows.map((s) => (
                <Fragment key={s.id}>
                  <tr className={cn(rowClass(false, acc.isOpen(s.id), ''), ONE_LINE_ROW)}>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(s.id, 'store')} onClick={() => acc.toggle(s.id, 'store')} title="بيانات المتجر">
                        <span className="font-medium text-[var(--c-text)]">{shortStoreName(s.name)}</span>
                      </AccordionCell>
                      <OpenLink href={storeUrl(s.slug)} label={`فتح متجر ${s.name}`} />
                    </td>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(s.id, 'team')} onClick={() => acc.toggle(s.id, 'team')} title="الفريق والأجهزة">
                        {formatTwoPartName(s.ownerName)}
                      </AccordionCell>
                    </td>
                    <td className="py-2.5 px-1.5 tabular-nums">{day(s.createdAt)}</td>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(s.id, 'payments')} onClick={() => acc.toggle(s.id, 'payments')} title="سجل الدفعات">
                        {s.subscribed ? (
                          <span className="text-[var(--c-brand)]">
                            {PERIOD_NAME[s.periodKind].running} حتى {day(s.paidUntil!)}
                          </span>
                        ) : s.paidUntil ? (
                          <span className="text-amber-800">
                            {PERIOD_NAME[s.periodKind].ended} {day(s.paidUntil)}
                          </span>
                        ) : (
                          <span className="text-[var(--c-muted)]">لا يوجد</span>
                        )}
                      </AccordionCell>
                    </td>
                    <td className="py-2.5 px-1.5">
                      {s.lastPaidAt ? (
                        <AccordionCell open={acc.isOpen(s.id, 'payments')} onClick={() => acc.toggle(s.id, 'payments')} title="سجل الدفعات">
                          {s.lastMethod === 'platform' ? 'تفعيل يدوي' : <span className="tabular-nums">{formatMoney(s.lastAmount ?? 0)}</span>}
                        </AccordionCell>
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
                      <AccordionCell open={acc.isOpen(s.id, 'actions')} onClick={() => acc.toggle(s.id, 'actions')} title="إجراءات المتجر">
                        إجراءات
                      </AccordionCell>
                    </td>
                  </tr>
                  <AccordionRow open={acc.isOpen(s.id)} colSpan={7} className={DETAILS_ROW}>
                    <div className="w-0 min-w-full">
                      {acc.open?.id === s.id &&
                        (acc.open.panel === 'actions' ? (
                          <div className="flex flex-wrap items-center justify-center gap-2 py-1">
                            {s.status === 'suspended' ? (
                              <RowAction wide icon={Play} label="تفعيل المتجر" store={s.name} tone="brand" onClick={() => setAction({ kind: 'activate', store: s })} />
                            ) : (
                              s.status !== 'blocked' && (
                                <RowAction wide icon={CirclePause} label="إيقاف" store={s.name} tone="danger" onClick={() => setAction({ kind: 'stop', store: s })} />
                              )
                            )}
                            <RowAction
                              wide
                              icon={CalendarPlus}
                              label="تفعيل اشتراك"
                              store={s.name}
                              tone="plain"
                              onClick={() => (setPlan('9m'), setAction({ kind: 'subscribe', store: s }))}
                            />
                            <RowAction
                              wide
                              icon={Gift}
                              label="تجربة مجانية"
                              store={s.name}
                              tone="plain"
                              onClick={() => (setTrial({ amount: '7', unit: 'days' }), setAction({ kind: 'trial', store: s }))}
                            />
                            {s.status === 'blocked' ? (
                              <RowAction wide icon={ShieldCheck} label="فك الحظر" store={s.name} tone="brand" onClick={() => setAction({ kind: 'unblock', store: s })} />
                            ) : (
                              <RowAction wide icon={ShieldBan} label="حظر" store={s.name} tone="danger" onClick={() => setAction({ kind: 'block', store: s })} />
                            )}
                            <RowAction wide icon={Trash2} label="حذف المتجر" store={s.name} tone="danger" onClick={() => setAction({ kind: 'delete', store: s })} />
                          </div>
                        ) : (
                          <StoreDetailsPanel id={s.id} panel={acc.open.panel} />
                        ))}
                    </div>
                  </AccordionRow>
                </Fragment>
              ))
            )}
          </tbody>
        </DataTable>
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
        destructive={action?.kind === 'stop' || action?.kind === 'block' || action?.kind === 'delete'}
        title={
          action
            ? {
                activate: 'تفعيل المتجر',
                subscribe: 'تفعيل اشتراك',
                trial: 'تجربة مجانية',
                delete: 'حذف المتجر نهائيًا',
                block: 'حظر المتجر نهائيًا',
                unblock: 'فك حظر المتجر',
                stop: 'إيقاف المتجر',
              }[action.kind] + `: ${action.store.name}`
            : ''
        }
        confirmLabel={action ? { activate: 'تفعيل', subscribe: 'تفعيل', trial: 'تفعيل التجربة', delete: 'حذف', block: 'حظر', unblock: 'فك الحظر', stop: 'إيقاف' }[action.kind] : ''}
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
          ) : action?.kind === 'trial' ? (
            <div className="space-y-2">
              <p>
                {action.store.status === 'suspended' ? 'تبدأ التجربة من الآن، ويبقى المتجر متوقفًا حتى يُشغَّل. ' : 'يبدأ المتجر تجربة مجانية من الآن للمدة المكتوبة، '}
                ويرى صاحبه أنه في تجربة مجانية، ثم صفحة الاشتراك عند نهايتها. لا تُفعَّل فوق اشتراك ما زال ساريًا.
              </p>
              <div className="flex items-center gap-2">
                <Input
                  value={trial.amount}
                  onChange={(e) => setTrial((t) => ({ ...t, amount: integerDigits(e.target.value) }))}
                  inputMode="numeric"
                  className="max-w-24 text-center"
                  aria-label="المدة"
                />
                <div role="radiogroup" aria-label="الوحدة" className="flex gap-1.5">
                  {(['days', 'minutes'] as const).map((u) => (
                    <button key={u} type="button" onClick={() => setTrial((t) => ({ ...t, unit: u }))} className={chipCls(trial.unit === u)}>
                      {u === 'days' ? 'يوم' : 'دقيقة'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : action?.kind === 'delete' ? (
            'يُحذف المتجر الآن مع كل بياناته عندنا: الطلبات والمنتجات والعملاء والفريق والصور والإعدادات، ولا يمكن استرجاعه. ما أنشأه المتجر خارج المنصة، مثل قوالب واتساب وإعلانات ميتا، يبقى كما هو عند ميتا.'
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
            'تظهر لصاحب المتجر وفريقه صفحة أن المتجر موقوف من الإدارة مع رقم التواصل، ويتوقف استقبال الطلبات. لا يتغير الاشتراك ولا تُحذف البيانات، ومدة الاشتراك تستمر في العد. يعود المتجر كما كان بزر «تفعيل».'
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
