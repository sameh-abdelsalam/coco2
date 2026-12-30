import { DataTable } from '@/components/data-table';
import React, { useEffect, useRef, useState } from 'react';
import {
  Apple,
  Banknote,
  BadgeCheck,
  Gift,
  CalendarClock,
  Clock,
  History,
  ChevronLeft,
  Printer,
  CreditCard,
  Phone,
  Receipt,
  Smartphone,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import { Card, CardTable } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { FieldError, inputCls, scrollToFirstError } from '@/components/common/form';
import { PlanCards } from './PlanCards';
import { fetchSubscription, fetchSubscriptionPayments, startSubscriptionPayment, type PayMethod, type Subscription, type SubscriptionPayment } from '@/lib/api/subscription-api';
import { errorMessage } from '@/lib/api/client';
import { useLastSeen } from '@/lib/last-seen';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';
import { isEgyptMobile } from '@/lib/phone';
import { notify } from '@/lib/notify';
import { fetchProfile } from '@/lib/api/profile-api';
import { printSubscriptionInvoice } from '@/lib/print/subscription-invoice';
import { DateLines } from '@/components/common/DateLines';

/** The payment ways (owner 2026-12-07): each opens EasyKash's page on that way alone. */
const METHODS: { id: PayMethod; icon: LucideIcon; title: string; hint: string }[] = [
  { id: 'card', icon: CreditCard, title: 'بطاقة بنكية', hint: 'Visa أو Mastercard' },
  { id: 'wallet', icon: Wallet, title: 'محفظة إلكترونية', hint: 'فودافون كاش وغيرها من المحافظ' },
  { id: 'applepay', icon: Apple, title: 'Apple Pay', hint: 'من هاتف iPhone أو جهاز Mac' },
  { id: 'fawry', icon: Receipt, title: 'فوري', hint: 'كود يُدفع في أي منفذ فوري خلال 3 ساعات' },
  { id: 'aman', icon: Banknote, title: 'أمان', hint: 'كود يُدفع نقدًا في أي منفذ أمان خلال 3 ساعات' },
];

/**
 * The subscription (plans since 2026-12-10): its state, then the payment ways. A way opens
 * EasyKash's page on that way; the plan's months are added only when EasyKash confirms the payment to the API.
 */
export const SubscriptionSettings: React.FC<{ storePhone?: string }> = ({ storePhone = '' }) => {
  // A confirmed payment is announced live (area subscription). While one is awaited the page also
  // looks once a minute, which makes the API ask EasyKash, and on coming back to it: a payment shows here as soon as EasyKash confirms it (owner 2026-12-07:
  // never a manual refresh).
  const [again, setAgain] = useState(0);
  const { data, error } = useLastSeen('subscription', fetchSubscription, { areas: ['subscription'], again });
  const waiting = data?.waiting ?? null;
  useEffect(() => {
    const look = () => document.visibilityState === 'visible' && setAgain((n) => n + 1);
    document.addEventListener('visibilitychange', look);
    window.addEventListener('pageshow', look);
    const timer = waiting ? window.setInterval(look, 60_000) : undefined;
    // At the end of the 3-hour window the card goes away by itself.
    const end = waiting ? window.setTimeout(look, Math.max(0, new Date(waiting.expiresAt).getTime() - Date.now()) + 1000) : undefined;
    return () => {
      window.clearTimeout(end);
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('pageshow', look);
      window.clearInterval(timer);
    };
  }, [waiting]);
  // The payment that was awaited is confirmed: say so once. A waiting window that simply runs
  // out also ends the wait, and a renewal was already active before it — so the paid-until date
  // itself must have moved later before this says a payment arrived.
  const wasWaiting = useRef<{ waiting: boolean; until: number }>({ waiting: false, until: 0 });
  useEffect(() => {
    const until = data?.paidUntil ? new Date(data.paidUntil).getTime() : 0;
    if (paymentArrived(wasWaiting.current, !!waiting, !!data?.active, until)) notify.success('تم تأكيد الدفع', { description: 'تم تفعيل الاشتراك.' });
    wasWaiting.current = { waiting: !!waiting, until: waiting ? until : wasWaiting.current.until };
  }, [waiting, data?.active, data?.paidUntil]);
  // Filled from the store's saved phone (owner 2026-12-07); the owner may change it.
  const [mobile, setMobile] = useState(storePhone);
  useEffect(() => {
    if (storePhone) setMobile((m) => m || storePhone);
  }, [storePhone]);
  const [mobileError, setMobileError] = useState('');
  const [paying, setPaying] = useState<PayMethod | null>(null);
  // Read at once, like the state: two ways pressed in the same moment must not open two payments.
  const payingRef = useRef(false);
  // Back from EasyKash may restore this page from the browser's cache: the tiles open again.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => e.persisted && ((payingRef.current = false), setPaying(null));
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  const [plan, setPlan] = useState('9m');
  const pay = async (method: PayMethod) => {
    if (payingRef.current) return;
    const err = !mobile.trim() ? 'يلزم إدخال رقم الهاتف أولًا.' : !isEgyptMobile(mobile) ? 'رقم الهاتف غير صحيح.' : '';
    if (err) {
      setMobileError(err);
      scrollToFirstError();
      return;
    }
    setMobileError('');
    payingRef.current = true;
    setPaying(method);
    try {
      const { url } = await startSubscriptionPayment(effectivePlan, mobile, method);
      window.location.assign(url);
    } catch (e) {
      notify.error('تعذر فتح صفحة الدفع', { description: errorMessage(e) });
      payingRef.current = false;
      setPaying(null);
    }
  };

  if (!data)
    return (
      <Card icon={BadgeCheck} title="اشتراك المنصة" description="حالة الاشتراك في CoCo Orders.">
        {error ? (
          <p className="text-xs text-[var(--c-text-2)]">{error}</p>
        ) : (
          <div className="flex justify-center py-6">
            <DotsSpinner />
          </div>
        )}
      </Card>
    );

  const until = data.paidUntil ? formatCairoTime(data.paidUntil, { dateStyle: 'long' }) : '';
  const effectivePlan = data.plans.some((p) => p.id === plan) ? plan : (data.plans[0]?.id ?? '');

  return (
    <div className="motion-stagger space-y-3">
      <Card icon={BadgeCheck} title="اشتراك المنصة" description="حالة الاشتراك في CoCo Orders.">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-[var(--c-text-2)]">{data.trial ? 'التجربة المجانية: 7 أيام بكل المميزات.' : 'بلا عمولة على الطلبات، وبلا حدود للطلبات والمنتجات.'}</p>
          <div
            className={cn(
              'flex items-center gap-2 px-3 py-2 rounded-container text-sm font-medium',
              data.active ? 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]' : 'bg-amber-50 text-amber-800',
            )}
          >
            <CalendarClock className="w-4 h-4 shrink-0" />
            {data.active ? `${data.trial ? 'التجربة سارية' : 'ساري'} حتى ${until}` : until ? `انتهى في ${until}` : 'لا يوجد اشتراك مدفوع'}
          </div>
        </div>
      </Card>

      {waiting && <WaitingCard waiting={waiting} />}

      <Card icon={Gift} title="الباقة" description="كل الباقات بكل المميزات والدعم الفني الكامل؛ الأطول أوفر وفيها شهور هدية.">
        {data.plans.length ? (
          <PlanCards plans={data.plans} value={effectivePlan} onChange={setPlan} />
        ) : (
          <p className="text-xs text-[var(--c-text-2)]">لا توجد باقات متاحة الآن. حاول مرة أخرى بعد قليل.</p>
        )}
      </Card>

      <Card icon={Smartphone} title="رقم الهاتف" description="يُرسل مع الدفعة إلى EasyKash، ويصل عليه كود فوري أو أمان.">
        <div className="max-w-sm space-y-1.5">
          <div className="relative">
            <Phone className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--c-muted)] pointer-events-none" />
            <input
              value={mobile}
              onChange={(e) => {
                setMobile(e.target.value);
                if (mobileError) setMobileError('');
              }}
              inputMode="tel"
              autoComplete="tel"
              placeholder="01xxxxxxxxx"
              aria-label="رقم الهاتف"
              aria-invalid={!!mobileError}
              className={cn(inputCls, 'pr-9 text-right tabular-nums', mobileError && 'border-rose-400')}
            />
          </div>
          <FieldError message={mobileError} />
        </div>
      </Card>

      <Card
        icon={CreditCard}
        title={data.active ? 'تجديد الاشتراك' : 'دفع الاشتراك'}
        description={data.active ? 'التجديد يضيف مدة الباقة بعد نهاية الاشتراك الحالي. اختر طريقة الدفع.' : 'اختر طريقة الدفع لفتح صفحة الدفع عليها مباشرة.'}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {METHODS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => pay(m.id)}
                disabled={paying !== null || !effectivePlan}
                className="motion-micro motion-press group flex items-center gap-3 p-3 rounded-container border border-[var(--c-line)] bg-[var(--c-surface)] text-right hover:border-[var(--c-brand)] hover:bg-[var(--c-surface-2)] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span className="flex items-center justify-center w-10 h-10 shrink-0 rounded-control bg-[var(--c-brand-soft)] text-[var(--c-brand)]">
                  <m.icon className="w-5 h-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-[var(--c-text)]">{m.title}</span>
                  <span className="block text-[11px] text-[var(--c-muted)] mt-0.5">{m.hint}</span>
                </span>
                {paying === m.id ? <DotsSpinner /> : <ChevronLeft className="w-4 h-4 shrink-0 text-[var(--c-line-strong)] group-hover:text-[var(--c-brand)]" />}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[var(--c-muted)]">يتم الدفع في صفحة EasyKash الآمنة، ويُفعَّل الاشتراك فور تأكيد الدفع.</p>
        </div>
      </Card>
      <PaymentHistory again={again} />
    </div>
  );
};

const CASH_PLACE: Partial<Record<PayMethod, string>> = { fawry: 'فوري', aman: 'أمان' };

/** A payment opened on EasyKash and not confirmed yet: what happens next for its way. */
const WaitingCard: React.FC<{ waiting: NonNullable<Subscription['waiting']> }> = ({ waiting }) => {
  const place = CASH_PLACE[waiting.method];
  const left = useCountdown(waiting.expiresAt);
  return (
    <Card icon={Clock} title={place ? `بانتظار الدفع في ${place}` : 'جار تأكيد الدفع'} description="يتم التحقق من الدفعة تلقائيًا، دون تحديث الصفحة.">
      <div className="space-y-2 text-sm text-[var(--c-text)]">
        {place ? (
          <>
            <p>
              تم إرسال كود الدفع في رسالة إلى الرقم{' '}
              <span className="tabular-nums" dir="ltr">
                {waiting.mobile}
              </span>
              . يُدفع مبلغ {formatMoney(waiting.amount)} بالكود في أي منفذ {place} قبل انتهاء الوقت المتبقي.
            </p>
            <p className="text-xs text-[var(--c-text-2)]">يُفعَّل الاشتراك هنا تلقائيًا خلال دقائق من الدفع. يمكن أيضًا اختيار طريقة دفع أخرى بالأسفل.</p>
          </>
        ) : (
          <>
            <p>إذا اكتمل الدفع في صفحة EasyKash، يظهر الاشتراك مفعّلًا هنا خلال دقيقة.</p>
            <p className="text-xs text-[var(--c-text-2)]">إذا لم يكتمل الدفع، يمكن اختيار طريقة دفع أخرى بالأسفل.</p>
          </>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--c-muted)]">
          <span className="flex items-center gap-2">
            <DotsSpinner />
            جار التحقق
          </span>
          <span>
            الوقت المتبقي للدفع{' '}
            <span dir="ltr" className="tabular-nums font-medium text-[var(--c-text)]">
              {left}
            </span>
          </span>
        </div>
      </div>
    </Card>
  );
};

/** hh:mm:ss left until `iso`, ticking each second; 00:00:00 once passed. */
function useCountdown(iso: string): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

const HISTORY_STATUS: Record<SubscriptionPayment['status'], { label: string; cls: string }> = {
  paid: { label: 'مدفوعة', cls: 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]' },
  pending: { label: 'بانتظار الدفع', cls: 'bg-amber-50 text-amber-800' },
  expired: { label: 'انتهت مهلتها', cls: 'bg-[var(--c-surface-2)] text-[var(--c-text-2)]' },
};

const WAY_NAMES: Record<string, string> = { card: 'بطاقة بنكية', wallet: 'محفظة إلكترونية', applepay: 'Apple Pay', fawry: 'فوري', aman: 'أمان' };

/** Prints a paid payment's invoice with the store name read now (the profile is small). */
const printInvoice = async (p: SubscriptionPayment) => {
  try {
    const { storeName } = await fetchProfile();
    await printSubscriptionInvoice({ storeName, amount: p.amount, method: WAY_NAMES[p.method] ?? p.method, ref: p.easykashRef, paidAt: p.paidAt ?? p.createdAt });
  } catch (e) {
    notify.error('تعذّر تجهيز الفاتورة', { description: errorMessage(e) });
  }
};

/** The store's own payments to CoCo: every attempt, its amount, way and result. */
const PaymentHistory: React.FC<{ again: number }> = ({ again }) => {
  const { data, error } = useLastSeen('subscription-payments', fetchSubscriptionPayments, { areas: ['subscription'], again });
  const rows = data?.data ?? [];
  if (!data && error)
    return (
      <Card icon={History} title="سجل المدفوعات" description="كل دفعة للاشتراك: المبلغ وطريقة الدفع ونتيجتها.">
        <p className="text-xs text-rose-700">تعذّر تحميل سجل المدفوعات. {error}</p>
      </Card>
    );
  if (!rows.length) return null;
  return (
    <Card icon={History} title="سجل المدفوعات" description="كل دفعة للاشتراك: المبلغ وطريقة الدفع ونتيجتها.">
      <CardTable>
        <DataTable className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-medium">
              {['التاريخ', 'المبلغ', 'طريقة الدفع', 'الحالة', 'رقم العملية', 'الفاتورة'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {rows.map((p) => (
              <tr key={p.id}>
                <td className="py-2.5 px-1.5 tabular-nums">
                  <DateLines text={formatCairoTime(p.paidAt ?? p.createdAt)} />
                </td>
                <td className="py-2.5 px-1.5 tabular-nums">{formatMoney(p.amount)}</td>
                <td className="py-2.5 px-1.5">{WAY_NAMES[p.method] ?? (p.method || 'لا يوجد')}</td>
                <td className="py-2.5 px-1.5">
                  <span className={cn('inline-block px-2 py-0.5 rounded-control text-[11px] font-medium', (HISTORY_STATUS[p.status] ?? HISTORY_STATUS.pending).cls)}>
                    {(HISTORY_STATUS[p.status] ?? HISTORY_STATUS.pending).label}
                  </span>
                </td>
                <td className="py-2.5 px-1.5 tabular-nums" dir="ltr">
                  {p.easykashRef || 'لا يوجد'}
                </td>
                <td className="py-2.5 px-1.5">
                  {p.status === 'paid' ? (
                    <button
                      type="button"
                      onClick={() => void printInvoice(p)}
                      className="motion-micro inline-flex items-center gap-1 text-[var(--c-brand)] hover:text-[var(--c-brand)] cursor-pointer"
                    >
                      <Printer className="size-3.5" />
                      طباعة
                    </button>
                  ) : (
                    'لا يوجد'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </CardTable>
    </Card>
  );
};

/** A waited-for payment arrived only when the wait ended and paid-until moved later. */
export function paymentArrived(prev: { waiting: boolean; until: number }, waiting: boolean, active: boolean, until: number): boolean {
  return prev.waiting && !waiting && active && until > prev.until;
}
