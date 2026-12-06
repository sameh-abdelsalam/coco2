import React, { useEffect, useRef, useState } from 'react';
import { Apple, Banknote, BadgeCheck, CalendarClock, Clock, ChevronLeft, CreditCard, Phone, Receipt, Smartphone, Wallet, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { FieldError, inputCls, scrollToFirstError } from '@/components/common/form';
import { fetchSubscription, startSubscriptionPayment, type PayMethod, type Subscription } from '@/lib/api/subscription-api';
import { errorMessage } from '@/lib/api/client';
import { useLastSeen } from '@/lib/last-seen';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';
import { isEgyptMobile } from '@/lib/phone';
import { notify } from '@/lib/notify';

/** The payment ways (owner 2026-12-07): each opens EasyKash's page on that way alone. */
const METHODS: { id: PayMethod; icon: LucideIcon; title: string; hint: string }[] = [
  { id: 'card', icon: CreditCard, title: 'بطاقة بنكية', hint: 'Visa أو Mastercard' },
  { id: 'wallet', icon: Wallet, title: 'محفظة إلكترونية', hint: 'فودافون كاش وغيرها من المحافظ' },
  { id: 'applepay', icon: Apple, title: 'Apple Pay', hint: 'من هاتف iPhone أو جهاز Mac' },
  { id: 'fawry', icon: Receipt, title: 'فوري', hint: 'كود يُدفع في أي منفذ فوري خلال 48 ساعة' },
  { id: 'aman', icon: Banknote, title: 'أمان', hint: 'كود يُدفع نقدًا في أي منفذ أمان خلال 48 ساعة' },
];

/**
 * The yearly subscription (owner, 2026-12-07): its state, then the payment ways. A way opens
 * EasyKash's page on that way; the year is added only when EasyKash confirms the payment to the API.
 */
export const SubscriptionSettings: React.FC<{ storePhone?: string }> = ({ storePhone = '' }) => {
  // Read again every 10 seconds while a payment is awaited and the page is in view, and on coming
  // back to the page, so a payment shows here as soon as EasyKash confirms it (owner 2026-12-07:
  // never a manual refresh).
  const [again, setAgain] = useState(0);
  const { data, error } = useLastSeen('subscription', fetchSubscription, again);
  const waiting = data?.waiting ?? null;
  useEffect(() => {
    const look = () => document.visibilityState === 'visible' && setAgain((n) => n + 1);
    document.addEventListener('visibilitychange', look);
    window.addEventListener('pageshow', look);
    const timer = waiting ? window.setInterval(look, 10_000) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('pageshow', look);
      window.clearInterval(timer);
    };
  }, [waiting]);
  // The payment that was awaited is confirmed: say so once.
  const wasWaiting = useRef(false);
  useEffect(() => {
    if (wasWaiting.current && !waiting && data?.active) notify.success('تم تأكيد الدفع', { description: 'تم تفعيل الاشتراك السنوي.' });
    wasWaiting.current = !!waiting;
  }, [waiting, data?.active]);
  // Filled from the store's saved phone (owner 2026-12-07); the owner may change it.
  const [mobile, setMobile] = useState(storePhone);
  useEffect(() => {
    if (storePhone) setMobile((m) => m || storePhone);
  }, [storePhone]);
  const [mobileError, setMobileError] = useState('');
  const [paying, setPaying] = useState<PayMethod | null>(null);
  // Back from EasyKash may restore this page from the browser's cache: the tiles open again.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => e.persisted && setPaying(null);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  const pay = async (method: PayMethod) => {
    const err = !mobile.trim() ? 'يلزم إدخال رقم الهاتف أولًا.' : !isEgyptMobile(mobile) ? 'رقم الهاتف غير صحيح.' : '';
    if (err) {
      setMobileError(err);
      scrollToFirstError();
      return;
    }
    setMobileError('');
    setPaying(method);
    try {
      const { url } = await startSubscriptionPayment(mobile, method);
      window.location.assign(url);
    } catch (e) {
      notify.error('تعذر فتح صفحة الدفع', { description: errorMessage(e) });
      setPaying(null);
    }
  };

  if (!data)
    return (
      <Card icon={BadgeCheck} title="اشتراك المنصة" description="حالة الاشتراك السنوي في CoCo Orders.">
        {error ? (
          <p className="text-xs text-[#555555]">{error}</p>
        ) : (
          <div className="flex justify-center py-6">
            <DotsSpinner />
          </div>
        )}
      </Card>
    );

  const until = data.paidUntil ? formatCairoTime(data.paidUntil, { dateStyle: 'long' }) : '';

  return (
    <div className="motion-stagger space-y-3">
      <Card icon={BadgeCheck} title="اشتراك المنصة" description="حالة الاشتراك السنوي في CoCo Orders.">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-[#555555]">الاشتراك السنوي</p>
            <p className="text-2xl font-bold text-[#333333]">{formatMoney(data.price)}</p>
            <p className="text-xs text-[#737373]">سنة كاملة من تاريخ الدفع، بلا أي رسوم إضافية.</p>
          </div>
          <div
            className={cn('flex items-center gap-2 px-3 py-2 rounded-container text-sm font-medium', data.active ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-amber-50 text-amber-800')}
          >
            <CalendarClock className="w-4 h-4 shrink-0" />
            {data.active ? `ساري حتى ${until}` : until ? `انتهى في ${until}` : 'لا يوجد اشتراك مدفوع'}
          </div>
        </div>
      </Card>

      {waiting && <WaitingCard waiting={waiting} />}

      <Card icon={Smartphone} title="رقم الهاتف" description="يُرسل مع الدفعة إلى EasyKash، ويصل عليه كود فوري أو أمان.">
        <div className="max-w-sm space-y-1.5">
          <div className="relative">
            <Phone className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#737373] pointer-events-none" />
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
        description={data.active ? 'التجديد يضيف سنة بعد نهاية الاشتراك الحالي. اختر طريقة الدفع.' : 'اختر طريقة الدفع لفتح صفحة الدفع عليها مباشرة.'}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {METHODS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => pay(m.id)}
                disabled={paying !== null}
                className="motion-micro motion-press group flex items-center gap-3 p-3 rounded-container border border-[#C8C8C8] bg-white text-right hover:border-[#0F9D58] hover:bg-[#F4FBF7] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span className="flex items-center justify-center w-10 h-10 shrink-0 rounded-control bg-[#EAF7F0] text-[#0F9D58]">
                  <m.icon className="w-5 h-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-[#333333]">{m.title}</span>
                  <span className="block text-[11px] text-[#737373] mt-0.5">{m.hint}</span>
                </span>
                {paying === m.id ? <DotsSpinner /> : <ChevronLeft className="w-4 h-4 shrink-0 text-[#A8A8A8] group-hover:text-[#0F9D58]" />}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[#737373]">يتم الدفع في صفحة EasyKash الآمنة، ويُفعَّل الاشتراك فور تأكيد الدفع.</p>
        </div>
      </Card>
    </div>
  );
};

const CASH_PLACE: Partial<Record<PayMethod, string>> = { fawry: 'فوري', aman: 'أمان' };

/** A payment opened on EasyKash and not confirmed yet: what happens next for its way. */
const WaitingCard: React.FC<{ waiting: NonNullable<Subscription['waiting']> }> = ({ waiting }) => {
  const place = CASH_PLACE[waiting.method];
  const deadline = formatCairoTime(new Date(new Date(waiting.createdAt).getTime() + 48 * 3600_000).toISOString(), { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <Card icon={Clock} title={place ? `بانتظار الدفع في ${place}` : 'جار تأكيد الدفع'} description="يتم التحقق من الدفعة تلقائيًا، دون تحديث الصفحة.">
      <div className="space-y-2 text-sm text-[#333333]">
        {place ? (
          <>
            <p>
              تم إرسال كود الدفع في رسالة إلى الرقم{' '}
              <span className="tabular-nums" dir="ltr">
                {waiting.mobile}
              </span>
              . يُدفع مبلغ {formatMoney(waiting.amount)} بالكود في أي منفذ {place} قبل <span className="tabular-nums">{deadline}</span>.
            </p>
            <p className="text-xs text-[#555555]">يُفعَّل الاشتراك هنا تلقائيًا خلال دقائق من الدفع. يمكن أيضًا اختيار طريقة دفع أخرى بالأسفل.</p>
          </>
        ) : (
          <>
            <p>إذا اكتمل الدفع في صفحة EasyKash، يظهر الاشتراك مفعّلًا هنا خلال دقيقة.</p>
            <p className="text-xs text-[#555555]">إذا لم يكتمل الدفع، يمكن اختيار طريقة دفع أخرى بالأسفل.</p>
          </>
        )}
        <div className="flex items-center gap-2 text-xs text-[#737373]">
          <DotsSpinner />
          <span>جار التحقق</span>
        </div>
      </div>
    </Card>
  );
};
