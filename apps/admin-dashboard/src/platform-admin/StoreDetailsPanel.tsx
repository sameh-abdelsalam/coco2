import { useEffect, useState } from 'react';
import { AccordionFields, DetailsTable } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';
import { platformApi, type StoreDetails } from './api';

export type StorePanel = 'store' | 'team' | 'payments' | 'log';

const at = (iso: string | null) => (iso ? formatCairoTime(iso) : '');
const cache = new Map<string, StoreDetails>();

const ACTIONS: Record<string, string> = {
  paid: 'دفع اشتراك',
  activated: 'تفعيل اشتراك من المنصة',
  stopped: 'إيقاف (إنهاء الاشتراك)',
  blocked: 'حظر',
  unblocked: 'فك الحظر',
  status_active: 'تشغيل',
  status_suspended: 'إيقاف قديم',
  deleted: 'حذف المتجر',
};
const PAY_STATUS: Record<string, string> = { paid: 'مدفوع', pending: 'بانتظار الدفع', abandoned: 'لم يكتمل' };
const ROLE: Record<string, string> = { owner: 'المالك', admin: 'مدير', staff: 'موظف' };
const STATE = { open: 'يعمل', paused: 'متوقف', closed: 'مغلق' };

/** The details of one store under its row; read once, then refreshed in the background (tick). */
export function StoreDetailsPanel({ id, panel, tick }: { id: string; panel: StorePanel; tick: number }) {
  const [d, setD] = useState(() => cache.get(id));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    platformApi
      .store(id)
      .then((x) => (cache.set(id, x), live && setD(x)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [id, tick]);

  if (!d) return failed ? <p className="text-center text-xs text-rose-700 py-2">تعذر تحميل بيانات المتجر.</p> : <DotsSpinner />;

  if (panel === 'store')
    return (
      <AccordionFields
        fields={[
          { label: 'المعرّف', value: d.id, ltr: true },
          { label: 'الرابط', value: d.slug, ltr: true },
          { label: 'النطاقات', value: d.domains.join('، ') },
          { label: 'الحالة الآن', value: d.status === 'blocked' ? `محظور منذ ${at(d.blockedAt)}` : STATE[d.state] },
          { label: 'الاشتراك حتى', value: at(d.paidUntil) + (d.trial ? ' (الأسبوع المجاني)' : '') },
          { label: 'الطلبات', value: String(d.counts.orders) },
          { label: 'المنتجات', value: String(d.counts.products) },
          { label: 'العملاء', value: String(d.counts.customers) },
        ]}
      />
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
      <DetailsTable
        headers={['المبلغ', 'الخطة', 'الطريقة', 'الحالة', 'الموبايل', 'أُنشئ', 'دُفع', 'مرجع البوابة']}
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
              ])
            : [['لا توجد دفعات', '', '', '', '', '', '', '']]
        }
      />
    );

  return (
    <DetailsTable
      headers={['الإجراء', 'التفاصيل', 'بواسطة', 'الوقت']}
      rows={d.log.length ? d.log.map((l) => [ACTIONS[l.action] ?? l.action, l.detail, <span dir="ltr">{l.by}</span>, at(l.at)]) : [['لا توجد إجراءات مسجلة', '', '', '']]}
    />
  );
}
