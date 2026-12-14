import { useEffect, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { notify } from '@/lib/notify';
import { AccordionFields, DetailsTable } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';
import { platformApi, type StoreDetails, type StoreService } from './api';
import { integerDigits } from '@/components/common/form';

export type StorePanel = 'store' | 'team' | 'payments' | 'log';

const at = (iso: string | null) => (iso ? formatCairoTime(iso) : '');
const cache = new Map<string, StoreDetails>();

/** Signing out must not leave one admin's store details for the next sign-in on this page. */
export const clearStoreDetailsCache = () => cache.clear();

/** The refund amount as typed: whole pounds within what is left, never silently rounded. */
export function refundAmount(amount: string, left: number): number | null {
  if (!/^\d+$/.test(amount.trim())) return null;
  const n = Number(amount.trim());
  return n > 0 && n <= left ? n : null;
}

const ACTIONS: Record<string, string> = {
  paid: 'دفع اشتراك',
  activated: 'تفعيل اشتراك من المنصة',
  stopped: 'إنهاء الاشتراك',
  blocked: 'حظر',
  unblocked: 'فك الحظر',
  status_active: 'تفعيل المتجر',
  status_suspended: 'إيقاف المتجر',
  deleted: 'حذف المتجر',
  refunded: 'استرداد مبلغ',
  service_off: 'إيقاف خدمة',
  service_on: 'تشغيل خدمة',
};
const PAY_STATUS: Record<string, string> = { paid: 'مدفوع', pending: 'بانتظار الدفع', abandoned: 'لم يكتمل' };
const ROLE: Record<string, string> = { owner: 'المالك', admin: 'مدير', staff: 'موظف' };
const SERVICES: { id: StoreService; label: string; note: string }[] = [
  { id: 'whatsapp', label: 'رسائل واتساب', note: 'رسائل التأكيد والتذكير والردود لعملاء المتجر' },
  { id: 'payments', label: 'الدفع الإلكتروني للعملاء', note: 'عند الإيقاف يبقى الدفع عند الاستلام فقط' },
  { id: 'ai', label: 'أدوات الذكاء الاصطناعي', note: 'تعديل تصميم المتجر من أداة الذكاء الاصطناعي' },
  { id: 'shipping', label: 'ربط شركات الشحن', note: 'إنشاء الشحنات عند شركات الشحن المربوطة' },
];
const SERVICE_NAME = Object.fromEntries(SERVICES.map((x) => [x.id, x.label])) as Record<string, string>;
const STATE = { open: 'يعمل', paused: 'منتهي الاشتراك', closed: 'مغلق' };

/** The details of one store under its row; read once, then refreshed in the background (tick). */
export function StoreDetailsPanel({ id, panel, tick }: { id: string; panel: StorePanel; tick: number }) {
  const [d, setD] = useState(() => cache.get(id));
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const [svc, setSvc] = useState<{ id: StoreService; on: boolean } | null>(null);
  const [refund, setRefund] = useState<{ pid: string; left: number } | null>(null);
  const [amount, setAmount] = useState('');
  const act = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      notify.success(done);
      setAgain((n) => n + 1);
    } catch (e) {
      notify.error('تعذر تنفيذ الإجراء', { description: e instanceof Error ? e.message : '' });
    }
  };
  useEffect(() => {
    let live = true;
    platformApi
      .store(id)
      .then((x) => (cache.set(id, x), live && setD(x)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [id, tick, again]);

  if (!d) return failed ? <p className="text-center text-xs text-rose-700 py-2">تعذر تحميل بيانات المتجر.</p> : <DotsSpinner />;

  if (panel === 'store')
    return (
      <div className="space-y-2">
        <AccordionFields
          fields={[
            { label: 'الاسم', value: d.name },
            { label: 'المعرّف', value: d.id, ltr: true },
            { label: 'الرابط', value: d.slug, ltr: true },
            { label: 'النطاقات', value: d.domains.join('، ') },
            { label: 'الحالة الآن', value: d.status === 'blocked' ? `محظور منذ ${at(d.blockedAt)}` : d.status === 'suspended' ? 'موقوف من الإدارة' : STATE[d.state] },
            { label: 'الاشتراك حتى', value: at(d.paidUntil) + (d.trial ? ' (الأسبوع المجاني)' : '') },
            { label: 'أُنشئ', value: at(d.createdAt) },
            { label: 'الطلبات', value: String(d.counts.orders) },
            { label: 'المنتجات', value: String(d.counts.products) },
            { label: 'العملاء', value: String(d.counts.customers) },
          ]}
        />
        <div className="grid gap-2 sm:grid-cols-2 rounded-icon border border-[var(--c-line)] bg-[var(--c-surface)] p-3">
          {SERVICES.map((x) => (
            <Switch key={x.id} checked={!d.servicesOff.includes(x.id)} onChange={(on) => setSvc({ id: x.id, on })} label={x.label} description={x.note} />
          ))}
        </div>
        <ConfirmDialog
          open={svc !== null}
          doneMessage={false}
          destructive={svc?.on === false}
          title={svc ? `${svc.on ? 'تشغيل' : 'إيقاف'} ${SERVICE_NAME[svc.id]}: ${d.name}` : ''}
          confirmLabel={svc?.on ? 'تشغيل' : 'إيقاف'}
          description={svc?.on ? 'تعود الخدمة للعمل في المتجر فورًا.' : 'تتوقف الخدمة في هذا المتجر فورًا حتى تُشغّل من هنا، ويبقى باقي المتجر يعمل.'}
          onConfirm={() => {
            const x = svc!;
            setSvc(null);
            void act(() => platformApi.setService(id, x.id, x.on), x.on ? 'تم تشغيل الخدمة' : 'تم إيقاف الخدمة');
          }}
          onCancel={() => setSvc(null)}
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
          headers={['المبلغ', 'الخطة', 'الطريقة', 'الحالة', 'الموبايل', 'أُنشئ', 'دُفع', 'مرجع البوابة', 'المسترد', 'استرداد']}
          rows={
            d.payments.length
              ? d.payments.map((p) => [
                  formatMoney(p.amount),
                  p.plan,
                  p.method,
                  PAY_STATUS[p.status] ?? p.status,
                  <span dir="ltr">{p.mobile}</span>,
                  at(p.createdAt),
                  at(p.paidAt),
                  <span dir="ltr">{p.ref}</span>,
                  p.refunded ? formatMoney(p.refunded) : '',
                  p.status === 'paid' && p.amount > p.refunded ? (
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
              : [['لا توجد دفعات', '', '', '', '', '', '', '', '', '']]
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
