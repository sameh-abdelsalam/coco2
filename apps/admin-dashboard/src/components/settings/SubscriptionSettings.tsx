import React, { useState } from 'react';
import { CreditCard } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { FieldError, FormActions, inputCls } from '@/components/common/form';
import { StatusNote } from '@/components/data-table';
import { fetchSubscription, startSubscriptionPayment } from '@/lib/api/subscription-api';
import { errorMessage } from '@/lib/api/client';
import { useLastSeen } from '@/lib/last-seen';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';
import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { notify } from '@/lib/notify';

/**
 * The yearly subscription (owner, 2026-12-07): its state and a payment through EasyKash. The
 * payment page is EasyKash's; the year is added only when EasyKash confirms the payment to the API,
 * so the card reads the state again when the owner comes back.
 */
export const SubscriptionSettings: React.FC = () => {
  const { data, error } = useLastSeen('subscription', fetchSubscription);
  const [mobile, setMobile] = useState('');
  const [mobileError, setMobileError] = useState('');
  const [paying, setPaying] = useState(false);

  const pay = async () => {
    if (!isEgyptMobile(mobile)) {
      setMobileError(PHONE_ERROR);
      return;
    }
    setMobileError('');
    setPaying(true);
    try {
      const { url } = await startSubscriptionPayment(mobile);
      window.location.assign(url);
    } catch (e) {
      notify.error('تعذر فتح صفحة الدفع', { description: errorMessage(e) });
      setPaying(false);
    }
  };

  const until = data?.paidUntil ? formatCairoTime(data.paidUntil, { dateStyle: 'long' }) : '';

  return (
    <Card icon={CreditCard} title="اشتراك المنصة" description="الاشتراك السنوي في CoCo Orders ودفعه إلكترونيًا.">
      {!data ? (
        error ? (
          <p className="text-xs text-[#555555]">{error}</p>
        ) : (
          <div className="flex justify-center py-6">
            <DotsSpinner />
          </div>
        )
      ) : (
        <div className="space-y-4">
          {data.active ? (
            <StatusNote tone="success" text={`الاشتراك ساري حتى ${until}.`} />
          ) : (
            <StatusNote tone="waiting" text={until ? `انتهى الاشتراك في ${until}.` : 'لا يوجد اشتراك مدفوع بعد.'} />
          )}

          <dl className="divide-y divide-[#C8C8C8] border border-[#C8C8C8] rounded-control">
            <div className="grid grid-cols-[10rem_1fr] gap-3 px-3 py-2.5 text-sm">
              <dt className="font-medium text-[#555555]">قيمة الاشتراك السنوي</dt>
              <dd className="text-[#333333]">{formatMoney(data.price)}</dd>
            </div>
            <div className="grid grid-cols-[10rem_1fr] gap-3 px-3 py-2.5 text-sm">
              <dt className="font-medium text-[#555555]">طرق الدفع</dt>
              <dd className="text-[#333333]">البطاقات البنكية والمحافظ الإلكترونية وفوري وأمان وApple Pay</dd>
            </div>
          </dl>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-[#333333]">رقم الهاتف للدفع</span>
            <input value={mobile} onChange={(e) => setMobile(e.target.value)} inputMode="tel" dir="ltr" placeholder="01xxxxxxxxx" className={`${inputCls} max-w-sm text-right`} />
            <FieldError message={mobileError} />
          </label>

          <FormActions
            saveLabel={data.active ? 'تجديد لسنة إضافية' : 'ادفع الاشتراك'}
            onSave={pay}
            saving={paying}
            note={data.active ? 'التجديد يضيف سنة بعد نهاية الاشتراك الحالي.' : undefined}
          />
        </div>
      )}
    </Card>
  );
};
