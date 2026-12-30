import { useRef, useState } from 'react';
import { Copy, Undo2 } from 'lucide-react';
import { DateLines } from '@/components/common/DateLines';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { Input } from '@/components/ui/input';
import { notify } from '@/lib/notify';
import { AccordionFields, DetailsTable } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';
import { PERIOD_NAME, platformApi } from './api';
import { usePlatformRead } from './use-list';
import { integerDigits } from '@/components/common/form';

export type StorePanel = 'store' | 'team' | 'payments' | 'log' | 'actions';

const text = (iso: string | null) => (iso ? formatCairoTime(iso) : '');
/** A date with its time under it (owner 2026-12-14). */
const at = (iso: string | null) => (iso ? <DateLines text={formatCairoTime(iso)} /> : '');

/** The store's id, short; a click copies the whole id. */
function ShortId({ id }: { id: string }) {
  const copy = () =>
    navigator.clipboard.writeText(id).then(
      () => notify.success('تم نسخ المعرّف'),
      () => notify.error('تعذر نسخ المعرّف'),
    );
  return (
    <button
      type="button"
      onClick={copy}
      title="نسخ المعرّف"
      dir="ltr"
      className="motion-micro inline-flex items-center gap-1 text-xs text-[var(--c-text-2)] hover:text-[var(--c-text)] cursor-pointer"
    >
      {id.slice(0, 8)}
      <Copy className="w-3 h-3" />
    </button>
  );
}

/** How a subscription started: the platform turned it on by hand, or the merchant paid. */
export const activationOf = (method: string) => (method === 'platform' ? 'تفعيل يدوي' : 'تفعيل تلقائي');

/** The refund amount as typed: whole pounds within what is left, never silently rounded. */
export function refundAmount(amount: string, left: number): number | null {
  if (!/^\d+$/.test(amount.trim())) return null;
  const n = Number(amount.trim());
  return n > 0 && n <= left ? n : null;
}

const ACTIONS: Record<string, string> = {
  paid: 'دفع اشتراك',
  activated: 'تفعيل اشتراك يدوي',
  trial: 'تجربة مجانية',
  stopped: 'إنهاء الاشتراك',
  blocked: 'حظر',
  unblocked: 'فك الحظر',
  status_active: 'تفعيل المتجر',
  status_suspended: 'إيقاف المتجر',
  deleted: 'حذف المتجر',
  refunded: 'استرداد مبلغ',
};
const PAY_STATUS: Record<string, string> = { paid: 'مدفوع', pending: 'بانتظار الدفع', abandoned: 'لم يكتمل' };
const ROLE: Record<string, string> = { owner: 'المالك', admin: 'مدير', employee: 'عضو فريق' };
const STATE = { open: 'يعمل', paused: 'منتهي الاشتراك', closed: 'مغلق' };

/** The details of one store under its row: from the panel's memory, read again when the platform changes. */
export function StoreDetailsPanel({ id, panel }: { id: string; panel: StorePanel }) {
  const [again, setAgain] = useState(0);
  const { data: d, failed } = usePlatformRead(`store:${id}`, () => platformApi.store(id), again);
  const [refund, setRefund] = useState<{ pid: string; left: number } | null>(null);
  const [amount, setAmount] = useState('');
  // The refund dialog closes before the write lands: one action at a time, so the same
  // refund is never recorded twice from a second confirm.
  const running = useRef(false);
  const act = async (work: () => Promise<unknown>, done: string) => {
    if (running.current) return;
    running.current = true;
    try {
      await work();
      notify.success(done);
    } catch (e) {
      notify.error('تعذر تنفيذ الإجراء', { description: e instanceof Error ? e.message : '' });
    } finally {
      running.current = false;
      // After a failure too: the answer may be lost while the write landed.
      setAgain((n) => n + 1);
    }
  };
  const owner = d?.team.find((m) => m.role === 'owner');
  if (!d) return failed ? <p className="text-center text-xs text-rose-700 py-2">تعذر تحميل بيانات المتجر.</p> : <DotsSpinner />;

  if (panel === 'store')
    return (
      <div className="space-y-2">
        <AccordionFields
          fields={[
            { label: 'الاسم', value: d.name },
            { label: 'موبايل المالك', value: owner?.phone, ltr: true },
            { label: 'المعرّف', value: <ShortId id={d.id} /> },
            { label: 'الرابط', value: d.slug, ltr: true },
            { label: 'النطاقات', value: d.domains.join('، ') },
            { label: 'الحالة الآن', value: d.status === 'blocked' ? `محظور منذ ${text(d.blockedAt)}` : d.status === 'suspended' ? 'موقوف من الإدارة' : STATE[d.state] },
            { label: 'المدة الحالية', value: d.paidUntil && new Date(d.paidUntil).getTime() > Date.now() ? PERIOD_NAME[d.periodKind].running : PERIOD_NAME[d.periodKind].ended },
            { label: 'تنتهي في', value: at(d.paidUntil) },
            { label: 'أُنشئ', value: at(d.createdAt) },
            { label: 'الطلبات', value: String(d.counts.orders) },
            { label: 'المنتجات', value: String(d.counts.products) },
            { label: 'العملاء', value: String(d.counts.customers) },
          ]}
        />
      </div>
    );

  if (panel === 'team')
    return (
      <div className="space-y-2">
        <DetailsTable
          headers={['الاسم', 'الدور', 'الموبايل', 'البريد', 'الحساب', 'أُنشئ', 'آخر دخول']}
          rows={d.team.map((m) => [
            m.name,
            ROLE[m.role] ?? m.role,
            <span dir="ltr">{m.phone}</span>,
            <span dir="ltr">{m.email}</span>,
            m.active ? 'مفعّل' : 'موقوف',
            at(m.createdAt),
            at(m.signedInAt) || 'لا يوجد',
          ])}
        />
        <DetailsTable
          headers={['جهاز فُتح عليه الحساب', 'آخر ظهور', 'المنع']}
          rows={d.devices.length ? d.devices.map((x) => [<span dir="ltr">{x.id.slice(0, 12)}</span>, at(x.seenAt), x.banned ? 'محظور' : '']) : [['لا توجد أجهزة مسجلة', '', '']]}
        />
      </div>
    );

  if (panel === 'payments')
    return (
      <>
        <DetailsTable
          headers={['المبلغ', 'الخطة', 'طريقة التفعيل', 'الحالة', 'موبايل الدفع', 'التاريخ', 'مرجع البوابة', 'المسترد', 'استرداد']}
          rows={
            d.payments.length
              ? d.payments.map((p) => [
                  formatMoney(p.amount),
                  p.plan,
                  activationOf(p.method),
                  p.method === 'platform' ? 'لم يُدفع' : (PAY_STATUS[p.status] ?? p.status),
                  <span dir="ltr">{p.mobile}</span>,
                  // A hand activation has one date (when it was turned on); a payment its paid time, else when it began.
                  at(p.paidAt ?? p.createdAt),
                  <span dir="ltr">{p.ref}</span>,
                  p.refunded ? formatMoney(p.refunded) : '',
                  p.status === 'paid' && p.method !== 'platform' && p.amount > p.refunded ? (
                    <button
                      type="button"
                      onClick={() => (setAmount(String(p.amount - p.refunded)), setRefund({ pid: p.id, left: p.amount - p.refunded }))}
                      className="motion-micro inline-flex items-center gap-1 px-2 py-1 rounded-control border border-rose-300 bg-[var(--c-surface)] text-rose-700 text-[11px] cursor-pointer"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      استرداد
                    </button>
                  ) : (
                    ''
                  ),
                ])
              : [['لا توجد دفعات', '', '', '', '', '', '', '', '']]
          }
        />
        <ConfirmDialog
          open={refund !== null}
          doneMessage={false}
          destructive
          title={`استرداد مبلغ: ${d.name}`}
          confirmLabel="تسجيل الاسترداد"
          description={
            <div className="space-y-2">
              <p>يُرد المبلغ من لوحة EasyKash أولًا، ثم يُسجل هنا. الاسترداد الكامل يخصم مدة الباقة من الاشتراك، والجزئي يُسجل فقط.</p>
              <label className="block text-sm text-[var(--c-text)]">
                المبلغ (المتبقي للاسترداد {formatMoney(refund?.left ?? 0)})
                <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(integerDigits(e.target.value))} className="mt-1 max-w-sm" dir="ltr" />
              </label>
            </div>
          }
          onConfirm={() => {
            const x = refund!;
            const n = refundAmount(amount, x.left);
            if (n === null) return notify.error('اكتب مبلغًا صحيحًا من 1 إلى ' + x.left);
            setRefund(null);
            void act(() => platformApi.refund(id, x.pid, n), 'تم تسجيل الاسترداد');
          }}
          onCancel={() => setRefund(null)}
        />
      </>
    );

  return (
    <DetailsTable
      headers={['الإجراء', 'التفاصيل', 'بواسطة', 'الوقت']}
      rows={d.log.length ? d.log.map((l) => [ACTIONS[l.action] ?? l.action, l.detail, <span dir="ltr">{l.by}</span>, at(l.at)]) : [['لا توجد إجراءات مسجلة', '', '', '']]}
    />
  );
}
