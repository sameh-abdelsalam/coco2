import { cn } from 'cn';
import { Chips, Field, FieldError, inputCls } from '@/components/common/form';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { formatMoney } from '@/lib/money';
import { refundChannels } from '@/lib/order-flow/payment-options';
import { MONEY_STATUSES, SHIPPING_PAYERS, type ShippingPayer } from '@/lib/returns-store';
import type { ReturnWizard } from './use-return-wizard';

/** Who owes whom, as one sentence. */
export const balanceText = (balance: number) =>
  balance > 0 ? `مستحق للعميل: ${formatMoney(Math.abs(balance))}` : balance < 0 ? `مستحق على العميل: ${formatMoney(Math.abs(balance))}` : 'لا توجد مبالغ بين المتجر والعميل';

export const balanceCls = (balance: number) =>
  cn(
    'rounded-container p-3 text-center text-sm font-bold',
    balance > 0 ? 'bg-amber-50 text-amber-800' : balance < 0 ? 'bg-rose-50 text-rose-700' : 'bg-[var(--c-brand-soft)] text-[var(--c-text-2)]',
  );

/**
 * A new exchange's money as the server quoted it: what the replacement order collects at the door,
 * or what the store owes back (the case balance alone would show only the shipping share as owed).
 */
export function ExchangeBalance({ w }: { w: ReturnWizard }) {
  return (
    <div className={balanceCls(w.exchangeDue > 0 ? -1 : w.balance)}>
      {w.difference > 0 && <span className="block">البديل أغلى بمبلغ {formatMoney(w.difference)}</span>}
      {w.difference < 0 && <span className="block">البديل أرخص بمبلغ {formatMoney(-w.difference)}</span>}
      {w.exchangeDue > 0
        ? `يحصّل المندوب من العميل ${formatMoney(w.exchangeDue)} مع طلب الاستبدال`
        : w.balance > 0
          ? `مستحق للعميل: ${formatMoney(w.balance)}`
          : 'لا يدفع العميل شيئًا مع طلب الاستبدال'}
    </div>
  );
}

/**
 * Step 4: the shipping cost and who pays it, money already paid, a surcharge for pieces the
 * customer damaged, the resulting balance, and paying the customer back now or later.
 */
export function WizardMoneyStep({ w }: { w: ReturnWizard }) {
  const s = w.suggestion;
  const channels = refundChannels();
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field
          label="تكلفة الشحن على المتجر"
          hint={s.methodName ? `من ${w.type === 'exchange' ? 'سعر الاستبدال' : 'سعر المرتجع'} في أسعار ${s.methodName} لهذه المحافظة.` : 'لا توجد طريقة شحن افتراضية بأسعار.'}
        >
          <MoneyInput value={w.shippingCost} onChange={w.setShippingCost} label="تكلفة الشحن" placeholder={String(s.cost)} />
        </Field>
        <Field
          label={w.type === 'exchange' ? 'مستحق للعميل من فرق السعر' : 'دفعه العميل في القطع الراجعة'}
          hint={w.type === 'exchange' ? 'يُحسب من فرق سعر البديل.' : 'محسوب من حساب الطلب.'}
        >
          <MoneyInput value={w.paidByCustomer} onChange={w.setPaidByCustomer} label="ما دفعه العميل في القطع" placeholder={String(w.effPaid)} />
        </Field>
      </div>

      <Field label="رقم تتبع شحنة الرجوع (اختياري)" hint="من شركة الشحن، لتعرف أين وصلت القطع." className="max-w-xs">
        <input value={w.returnTracking} onChange={(e) => w.setReturnTracking(e.target.value)} dir="ltr" className={inputCls} />
      </Field>

      <Chips label={`مصاريف الشحن (${formatMoney(w.effShipping)}) على من؟`} options={SHIPPING_PAYERS} value={w.effPayer} onChange={(v) => w.setPayer(v as ShippingPayer)} />
      {w.effPayer === 'fixed' && (
        <Field label="ما يدفعه العميل من الشحن" error={w.errors.share} className="max-w-xs">
          <MoneyInput value={w.customerShare} onChange={w.setCustomerShare} label="ما يدفعه العميل من الشحن" placeholder={String(s.customerShare)} />
        </Field>
      )}

      {w.type === 'refusal' && w.effPaid > 0 && (
        <Chips
          label={`دفع العميل ${formatMoney(w.effPaid)} مقدمًا. ماذا تفعل بهذا المبلغ؟`}
          options={[
            { id: 'deduct', label: 'خصم نصيبه من الشحن ورد الباقي' },
            { id: 'keep', label: 'الاحتفاظ بالمبلغ كله' },
            { id: 'refund_all', label: 'رده كاملًا' },
          ]}
          value={w.depositChoice}
          onChange={(v) => w.setDepositChoice(v as typeof w.depositChoice)}
        />
      )}

      {w.hasCustomerDamage && (
        <Field label="مبلغ إضافي على العميل بسبب التلف" hint="اتركه صفرًا إذا لن تطبق زيادة." className="max-w-xs">
          <MoneyInput value={w.surcharge} onChange={w.setSurcharge} label="مبلغ إضافي على العميل" placeholder="0" />
        </Field>
      )}

      {w.type === 'exchange' && !w.existing ? (
        <ExchangeBalance w={w} />
      ) : (
        <div className={balanceCls(w.balance)}>
          {balanceText(w.balance)}
          {w.balance > 0 && w.effShare + w.effSurcharge > 0 && (
            <span className="block text-[11px] font-normal mt-1">
              بعد خصم {formatMoney(w.effShare + w.effSurcharge)} {w.effSurcharge > 0 ? '(الشحن والزيادة)' : 'من الشحن'} من {formatMoney(w.effPaid)}
            </span>
          )}
        </div>
      )}

      {w.canRefundNow && !w.existing && (
        <div className="space-y-3 rounded-container border border-[var(--c-line)] p-3">
          <Chips
            label="متى يُرد المبلغ للعميل؟"
            options={[
              { id: 'now', label: 'رددتها الآن' },
              { id: 'later', label: 'تبقى مستحقة للعميل' },
            ]}
            value={w.refundNow ? 'now' : 'later'}
            onChange={(v) => w.setRefundNow(v === 'now')}
          />
          {w.refundNow && (
            <>
              <Chips
                label="طريقة الرد"
                options={channels.map((c) => ({ id: c, label: c }))}
                value={w.refund.channel || channels[0]}
                onChange={(v) => w.setRefund({ ...w.refund, channel: v })}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="الرقم أو الحساب المرسَل إليه" error={w.errors.refundTo}>
                  <input
                    value={w.refund.to}
                    placeholder={w.order?.customerPhone ?? ''}
                    onChange={(e) => w.setRefund({ ...w.refund, to: e.target.value })}
                    dir="ltr"
                    className={inputCls}
                  />
                </Field>
                <Field label="رقم العملية (اختياري)">
                  <input value={w.refund.reference} onChange={(e) => w.setRefund({ ...w.refund, reference: e.target.value })} dir="ltr" className={inputCls} />
                </Field>
              </div>
              <p className="text-[11px] text-[var(--c-muted)]">يُسجَّل في حساب الطلب أنه رُد للعميل {formatMoney(w.balance)} مرة واحدة.</p>
            </>
          )}
          <FieldError message={w.saved?.refundError} />
        </div>
      )}

      {w.type !== 'exchange' && !w.refundChosen && (
        <p className="text-xs text-[var(--c-text-2)]">
          حالة المبالغ: <span className={MONEY_STATUSES.find((s) => s.id === w.effMoneyStatus)?.color}>{MONEY_STATUSES.find((s) => s.id === w.effMoneyStatus)?.label}</span>
          <span className="block text-[11px] text-[var(--c-muted)] mt-0.5">تُحسب من المبالغ أعلاه. الرد والتحصيل والتنازل يُسجَّلون من صفحة المرتجعات بعد الحفظ.</span>
        </p>
      )}
      {w.moneyFailed && <p className="text-[11px] text-amber-700">تعذّر تحديث المبالغ الآن. تُحسب من جديد عند الحفظ.</p>}
    </div>
  );
}
